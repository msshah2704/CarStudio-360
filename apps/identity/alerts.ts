import type { PoolClient } from "pg";
import { defaults, renderMessage } from "../../packages/validation/showroom";
export const enabled = (name: string) =>
	process.env.SHOWROOM_FEATURES?.split(",").includes(name) ?? false;
type Actor = { id: string; org: string; branch: string; showroom: string };
export async function alertTeam(
	c: PoolClient,
	u: Actor,
	job: string,
	event: string,
	targets?: string[],
	description?: string,
) {
	if (!enabled("notifications") || targets?.length === 0) return;
	if (targets && event !== "Removed") {
		const current = (
			await c.query(
				"select j.data->>'lead' as lead,j.data->>'assistant' as assistant,t.workers from identity_service.record j left join identity_service.current_team t on t.job=j.id where j.id=$1",
				[job],
			)
		).rows[0];
		targets = targets.filter(
			(id) =>
				current &&
				[current.lead, current.assistant, ...(current.workers ?? [])].includes(
					id,
				),
		);
		if (!targets.length) return;
	}
	const values = [u.org, u.branch, job, u.id, targets ?? null, event];
	const rows = await c.query(
		`select m.id,s.email,e.name,p.data as profile,customer.name as customer,j.data as work,creator.name as actor,settings.data as settings,b.published->>'name' as brand
from identity_service.record j join identity_service.customer customer on customer.id=j.person
join membership m on m.org=j.org and m.branch=j.branch and m.active
join employee e on e.id=m.employee_id join staff s on s.id=e.principal and s.active
join membership source on source.id=$4 join employee creator on creator.id=source.employee_id
left join identity_service.profile p on p.person=m.id
left join identity_service.content b on b.id='branding'
left join showroom_ops.preference settings on settings.subject=$6
where j.org=$1 and j.branch=$2 and j.id=$3 and j.kind='job' and
(case when $5::uuid[] is null then exists(select 1 from role_permission rp where rp.role_id=m.role_id and rp.code='accounts.manage') else m.id=any($5) end)`,
		values,
	);
	for (const r of rows.rows) {
		const removed = event === "Removed",
			service = description || r.work.service;
		const fields = {
			showroom_name: r.brand || u.showroom,
			customer_name: r.customer,
			vehicle_name: r.work.vehicle,
			staff_name: r.actor,
			job_id: job,
			service_name: service,
			status: event,
		};
		const settings = r.settings ?? defaults(event);
		const body = removed
			? "You are no longer assigned to job " + job
			: renderMessage(
					settings.template,
					fields,
					`${fields.showroom_name} · ${event} · ${r.actor} · ${r.customer} · ${r.work.vehicle} · ${service} · Job ${job}`,
				);
		const notice = (
			await c.query(
				"insert into showroom_ops.notice(org,branch,recipient,event,job,body) values($1,$2,$3,$4,$5,$6) returning id",
				[u.org, u.branch, r.id, event, job, body],
			)
		).rows[0];
		if (enabled("free-alerts")) {
			await queueWork(c, u, r.id, r.email, event, job);
			continue;
		}
		for (const channel of settings.via) {
			const address =
				channel === "Email"
					? r.email
					: channel === "SMS"
						? r.profile?.mobile
						: r.profile?.mobile;
			const link =
				(process.env.WEB_ORIGIN || "http://localhost:3000") +
				(targets ? "/staff?section=tasks" : "/admin?section=jobs") +
				"&job=" +
				job;
			await c.query(
				"insert into showroom_ops.delivery(org,branch,request,recipient,actor,channel,event,address,body) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",
				[
					u.org,
					u.branch,
					notice.id,
					r.id,
					u.id,
					channel,
					event,
					address || "",
					body + (removed ? "" : "\n" + link),
				],
			);
		}
	}
}
export async function enqueue(
	c: PoolClient,
	u: Actor,
	job: string,
	kind: string,
	targets?: string[],
	description?: string,
) {
	if (!enabled("notifications") || targets?.length === 0) return;
	await c.query("savepoint optional_alert");
	try {
		await c.query(
			"insert into showroom_ops.event(org,branch,job,actor,kind,targets,description) values($1,$2,$3,$4,$5,$6,$7)",
			[u.org, u.branch, job, u.id, kind, targets, description],
		);
	} catch {
		await c.query("rollback to optional_alert");
		console.warn(
			"Notification event storage unavailable. Reconcile job audit history.",
		);
	}
	await c.query("release optional_alert");
}
export async function drain(c: PoolClient) {
	const branches = await c.query("select org,id as branch,name from showroom");
	for (const b of branches.rows) {
		await c.query(
			"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
			[b.org, b.branch],
		);
		const batch = await c.query(
			"select * from showroom_ops.event where done is null and available<=now() order by created limit 20 for update skip locked",
		);
		for (const e of batch.rows) {
			await c.query("savepoint fanout");
			try {
				await alertTeam(
					c,
					{ ...b, id: e.actor, showroom: b.name },
					e.job,
					e.kind,
					e.targets ?? undefined,
					e.description,
				);
				await c.query("update showroom_ops.event set done=now() where id=$1", [
					e.id,
				]);
			} catch {
				await c.query("rollback to fanout");
				await c.query(
					"update showroom_ops.event set attempts=attempts+1,available=now()+least(3600,power(2,least(attempts,12)))*interval '1 second' where id=$1",
					[e.id],
				);
			}
			await c.query("release fanout");
		}
	}
}

type Sender = { org: string; branch: string; id: string };
async function policy(c: PoolClient, u: Sender) {
	return (
		await c.query(
			"select data from showroom_ops.preference where org=$1 and branch=$2 and subject='delivery-policy'",
			[u.org, u.branch],
		)
	).rows[0]?.data;
}
async function queueEmail(
	c: PoolClient,
	u: Sender,
	recipient: string,
	email: string,
	event: string,
	customer: boolean,
	job: string | null,
) {
	if (!enabled("email")) return;
	await c.query(
		`insert into showroom_ops.delivery(org,branch,request,recipient,actor,channel,event,address,body,external_route,assigned_job)
 values($1,$2,gen_random_uuid(),$3,$4,'Email',$5,$6,'Account update',$7,$8)`,
		[
			u.org,
			u.branch,
			recipient,
			u.id,
			event,
			email,
			customer ? "customer" : "team",
			job,
		],
	);
}
export async function accountCreated(
	c: PoolClient,
	u: Sender,
	recipient: string,
	email: string,
	customer: boolean,
) {
	if (!enabled("notifications") || !enabled("free-alerts")) return;
	if ((await policy(c, u))?.accountEmail)
		await queueEmail(c, u, recipient, email, "Account created", customer, null);
}
async function queueWork(
	c: PoolClient,
	u: Sender,
	recipient: string,
	email: string,
	event: string,
	job: string,
) {
	const rules = await policy(c, u);
	if (event === "Task completed" && rules?.completionEmail)
		await queueEmail(c, u, recipient, email, event, false, null);
	if (event !== "Assigned" && event !== "Reassigned") return;
	if (rules?.assignmentEmail)
		await queueEmail(c, u, recipient, email, event, false, job);
	if (!rules?.assignmentPush || !enabled("push")) return;
	await c.query(
		`insert into showroom_ops.delivery(org,branch,request,recipient,actor,channel,event,address,body,external_route,assigned_job)
 select org,branch,gen_random_uuid(),recipient,$4,'Push',$5,device::text,'Work assigned','team',$6
 from showroom_ops.destination where org=$1 and branch=$2 and recipient=$3 and channel='Push' and not customer`,
		[u.org, u.branch, recipient, u.id, event, job],
	);
}
const messages = {
	job: ["Booking confirmed", "Your workshop booking has been recorded."],
	complete: ["Completed", "Your vehicle service is complete."],
	invoice: [
		"Invoice generated",
		"Your invoice is available under Billing & invoices.",
	],
	payment: ["Payment received", "A payment was recorded against your invoice."],
};
export async function customerNotice(
	c: PoolClient,
	u: Actor,
	id: string,
	kind: string,
) {
	if (
		!enabled("free-alerts") ||
		!enabled("notifications") ||
		!Object.hasOwn(messages, kind)
	)
		return;
	const [event, body] = messages[kind as keyof typeof messages];
	await c.query("savepoint customer_alert");
	try {
		await c.query(
			"insert into showroom_ops.customer_notice(org,branch,recipient,event,body) select org,branch,id,$4,$5 from identity_service.customer where org=$1 and branch=$2 and id=$3 and active",
			[u.org, u.branch, id, event, body],
		);
	} catch {
		await c.query("rollback to customer_alert");
		console.warn("Customer notification unavailable. Check the record audit.");
	}
	await c.query("release customer_alert");
}
