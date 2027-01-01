import webPush from "web-push";
import { browserSubscription } from "../../packages/validation/showroom";
import { createSign } from "node:crypto";
import type { Pool, PoolClient } from "pg";

type Job = {
	id: string;
	org: string;
	branch: string;
	recipient: string;
	channel: string;
	external_route: string;
	event: string;
	created: Date;
	address: string;
	attempts: number;
};
const stop = (reason: string) => ({ status: "Cancelled", reason });
const updates: Record<string, string> = {
	"Account created": "Your account has been created",
	"Task completed": "A workshop task has been completed",
	Assigned: "New work assigned to you",
	Reassigned: "New work assigned to you",
};
const post = async (
	signal: AbortSignal,
	url: string,
	body: object,
	key?: string,
	id?: string,
) => {
	const response = await fetch(url, {
		method: "POST",
		redirect: "error",
		signal,
		headers: {
			"Content-Type":
				body instanceof URLSearchParams
					? "application/x-www-form-urlencoded"
					: "application/json",
			...(key ? { Authorization: "Bearer " + key } : {}),
			...(id ? { "Idempotency-Key": id } : {}),
		},
		body: body instanceof URLSearchParams ? body : JSON.stringify(body),
	});
	if (!response.ok) throw new Error("Provider unavailable");
	return response.json();
};
const encode = (value: object) =>
	Buffer.from(JSON.stringify(value)).toString("base64url");
async function push(
	token: string,
	signal: AbortSignal,
	deliver: typeof webPush.sendNotification,
) {
	const { PUSH_PUBLIC, PUSH_PRIVATE } = process.env;
	if (PUSH_PUBLIC && PUSH_PRIVATE) {
		const subscription = browserSubscription.parse(JSON.parse(token));
		await deliver(
			subscription,
			JSON.stringify({ data: { kind: "assignment" } }),
			{
				TTL: 300,
				timeout: 2900,
				urgency: "high",
				vapidDetails: {
					subject: "https://monsterthecarworld.pages.dev",
					publicKey: PUSH_PUBLIC,
					privateKey: PUSH_PRIVATE,
				},
			},
		);
		return true;
	}
	if (process.env.DEMO_HOST) return false;
	const { project_id, private_key, client_email } = JSON.parse(
		process.env.FCM_SERVICE_ACCOUNT ?? "{}",
	);
	if (!private_key || !client_email || !/^[-a-z0-9]+$/.test(project_id ?? ""))
		return false;
	const iat = Math.floor(Date.now() / 1000);
	const url = "https://oauth2.googleapis.com/token";
	const payload =
		encode({ alg: "RS256", typ: "JWT" }) +
		"." +
		encode({
			iss: client_email,
			scope: "https://www.googleapis.com/auth/firebase.messaging",
			aud: url,
			iat,
			exp: iat + 600,
		});
	const assertion =
		payload +
		"." +
		createSign("RSA-SHA256").update(payload).sign(private_key, "base64url");
	const auth = await post(
		signal,
		url,
		new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion,
		}),
	);
	if (!auth.access_token) return false;
	const result = await post(
		signal,
		"https://fcm.googleapis.com/v1/projects/" + project_id + "/messages:send",
		{
			message: {
				token,
				data: { kind: "assignment" },
				webpush: { headers: { TTL: "300" } },
			},
		},
		auth.access_token,
	);
	return !!result.name;
}
export async function sendFree(
	pool: Pool,
	c: PoolClient,
	job: Job,
	deliver = webPush.sendNotification,
) {
	const env = process.env;
	if (
		(env.DEMO_HOST
			? !(
					env.DEMO_HOST === "render" &&
					job.channel === "Push" &&
					job.external_route === "team" &&
					env.PUSH_PRIVATE &&
					env.PUSH_PUBLIC
				)
			: env.ALERT_ORG !== job.org) ||
		env.ALERT_BRANCH !== job.branch ||
		env.ALERT_POLICY !== "free-only" ||
		!["team", "customer"].includes(job.external_route) ||
		!["Email", "Push"].includes(job.channel)
	)
		return stop("External channel disabled");
	const customer = job.external_route === "customer";
	const assignment = job.event === "Assigned" || job.event === "Reassigned";
	if (
		!Object.hasOwn(updates, job.event) ||
		(customer && job.event !== "Account created") ||
		(job.channel === "Push" && !assignment)
	)
		return stop("Website only");
	const rule =
		job.channel === "Push"
			? "assignmentPush"
			: assignment
				? "assignmentEmail"
				: job.event === "Account created"
					? "accountEmail"
					: "completionEmail";
	const result = await c.query(
		`select case when $4='Push' then d.address else $5 end as address
 from showroom_ops.preference p left join showroom_ops.destination d
 on d.org=p.org and d.branch=p.branch and d.recipient=$3 and not d.customer and d.channel='Push'
 and d.device::text=$5 and d.changed<=$6
 where p.org=$1 and p.branch=$2 and p.subject='delivery-policy' and p.data->>($7::text)='true'
 and $6::timestamptz>now()-interval '1 hour'`,
		[
			job.org,
			job.branch,
			job.recipient,
			job.channel,
			job.address,
			job.created,
			rule,
		],
	);
	const to = result.rows[0]?.address;
	if (!to) return stop("Delivery disabled or expired");
	// Share a deadline across token exchange and delivery, below the database idle timeout.
	const signal = AbortSignal.timeout(2900);
	const accepted = {
		status: "Accepted",
		reason: "Accepted by provider, delivery unconfirmed",
	};
	try {
		if (job.channel === "Push")
			return (await push(to, signal, deliver))
				? accepted
				: stop("Push unavailable");
		const from = env.ALERT_FROM;
		const valid = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
		if (!from || !valid.test(from) || job.address !== to || !valid.test(to))
			return stop("Email configuration unavailable");
		const subject = updates[job.event];
		const message = {
			from,
			to,
			subject: "MonsterTheCarWorld · " + subject,
			text: subject + ". Sign in to MonsterTheCarWorld for details.",
		};
		if (!customer) {
			const account = env.CF_EMAIL_ACCOUNT;
			if (
				!account ||
				!/^[a-f0-9]{32}$/.test(account) ||
				!env.CF_EMAIL_TOKEN ||
				!env.CF_VERIFIED_EMAILS?.split(",")
					.map((x) => x.trim())
					.includes(to)
			)
				return stop("Verified team destination required");
			const response = await post(
				signal,
				"https://api.cloudflare.com/client/v4/accounts/" +
					account +
					"/email/sending/send",
				message,
				env.CF_EMAIL_TOKEN,
			);
			return response.success &&
				(response.result?.delivered?.includes(to) ||
					response.result?.queued?.includes(to))
				? accepted
				: stop("Team email not accepted");
		}
		if (!env.RESEND_API_KEY) return stop("Customer email disabled");
		// Independent committed reservation, even for a timeout or later rollback.
		// At most 90 x 31 = 2,790 attempts in any UTC calendar month.
		const budget =
			await pool.query(`insert into showroom_ops.email_budget(day,used) values((clock_timestamp() at time zone 'UTC')::date,1)
 on conflict(day) do update set used=showroom_ops.email_budget.used+1 where showroom_ops.email_budget.used<90 returning used`);
		if (!budget.rowCount) return stop("Free email budget exhausted");
		const sent = await post(
			signal,
			"https://api.resend.com/emails",
			message,
			env.RESEND_API_KEY,
			job.id,
		);
		return sent.id ? accepted : stop("Customer email not accepted");
	} catch {
		return {
			status:
				customer && job.channel === "Email" && job.attempts < 2
					? "Retry"
					: "Failed",
			reason: "Provider did not confirm acceptance",
		};
	}
}
