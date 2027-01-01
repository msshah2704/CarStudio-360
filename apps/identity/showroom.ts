import {
	BadRequestException,
	ForbiddenException,
	ConflictException,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import {
	actions,
	commission,
	defaults,
	inboxOnly,
	quoteMessage,
} from "../../packages/validation/showroom";
import {
	cents,
	decimalValue,
	totalBill,
} from "../../packages/validation/operations";
import { enabled, enqueue } from "./alerts";
import { orderAccess, branding } from "./operations";
type User = {
	id: string;
	org: string;
	branch: string;
	name: string;
	role: string;
	email: string;
	permissions: string[];
	showroom: string;
};
const allow = (ok: unknown) => {
	if (!ok) throw new ForbiddenException();
};
const valid = (ok: unknown) => {
	if (!ok) throw new BadRequestException();
};
const active = (feature: string) => {
	if (!enabled(feature)) throw new ServiceUnavailableException();
};
const jobs = `select j.id,j.person,j.data->>'service' as service,j.data->>'vehicle' as vehicle,j.day::text as day,a.name as customer,
j.data->>'lead' as lead,coalesce(t.workers,'{}'::uuid[]) as workers,
array_remove(array[j.data->>'lead',nullif(j.data->>'assistant','')]||coalesce(t.workers::text[],'{}'),null) as team,
done.id is not null as complete
from identity_service.record j join identity_service.customer a on a.id=j.person and a.org=j.org and a.branch=j.branch
left join identity_service.current_team t on t.job=j.id
left join identity_service.record done on done.reference=j.id and done.kind='complete' where j.kind='job'`;
const referrals = `select j.*,r.partner,r.created,i.id as invoice,i.data->>'number' as number,i.data->>'total' as total,
coalesce((select sum((data->>'amount')::numeric) from identity_service.record where kind='payment' and reference=i.id),0)::text as received,
coalesce((select jsonb_agg(f.data||jsonb_build_object('revision',revision,'created',created,'actor',actor) order by revision) from showroom_ops.finance f where f.job=j.id),'[]') as history
from (${jobs}) j join showroom_ops.referral r on r.job=j.id left join identity_service.record i on i.reference=j.id and i.kind='invoice'`;
export async function showroom(
	c: PoolClient,
	u: User,
	section: string,
	input?: unknown,
	sessionTag?: string,
) {
	const admin =
			u.role !== "Customer" && u.permissions.includes("accounts.manage"),
		customer = u.role === "Customer";
	const scope = [u.org, u.branch],
		actor = [...scope, u.id];
	const rows = async (sql: string, args: unknown[] = []) =>
		(await c.query(sql, args)).rows;
	const preference = async (key: string) =>
		(
			await rows("select data from showroom_ops.preference where subject=$1", [
				key,
			])
		)[0]?.data;
	const order = () => orderAccess(c, u);
	const pushAvailable =
		enabled("push") &&
		(process.env.DEMO_HOST !== "render" ||
			process.env.PUBLIC_SHOWROOM_ID === u.branch);
	if (section === "features")
		return {
			features: [
				"referrals",
				"commissions",
				"tasks",
				"notifications",
				"quotes",
				"sharing",
			].filter(enabled),
		};
	if (section === "destinations") {
		active("notifications");
		active("free-alerts");
		allow(!customer && sessionTag);
		const policy = (await preference("delivery-policy")) ?? inboxOnly;
		const found = await rows(
			"select device from showroom_ops.destination where recipient=$1 and channel='Push' and session_tag=$2",
			[u.id, sessionTag],
		);
		return {
			registered: !!found.length,
			push: pushAvailable && policy.assignmentPush,
			publicKey: process.env.PUSH_PUBLIC,
		};
	}
	if (section === "inbox") {
		active("notifications");
		if (customer) {
			active("free-alerts");
			return rows(
				"select id,event,body,seen,created from showroom_ops.customer_notice where recipient=$1 order by created desc",
				[u.id],
			);
		}
		return rows(
			`select id,event,job,body,seen,created from showroom_ops.notice n where recipient=$1 and ($2 or event='Removed' or exists(select 1 from (${jobs}) j where j.id=n.job and n.recipient::text=any(j.team))) order by created desc`,
			[u.id, admin],
		);
	}
	if (section === "partners") {
		active("referrals");
		allow(await order());
		return admin
			? rows(
					"select id,data,created from showroom_ops.partner order by data->>'name'",
				)
			: rows(
					"select id,jsonb_build_object('name',data->>'name','company',data->>'company','branch',data->>'branch','type',data->>'type','mobile',data->>'mobile') as data from showroom_ops.partner where data->>'active'='true'",
				);
	}
	if (section === "referrals") {
		active("referrals");
		allow(admin);
		return {
			partners: await rows("select id,data,created from showroom_ops.partner"),
			records: await rows(referrals),
			unlinked: await rows(
				"select id,customer,service,vehicle from (" +
					jobs +
					") j where not exists(select 1 from showroom_ops.referral where job=j.id)",
			),
		};
	}
	if (section === "tasks") {
		active("tasks");
		allow(!customer);
		const work = await rows(
			"select j.*, (select jsonb_agg(jsonb_build_object('id',m.id,'name',e.name)) from membership m join employee e on e.id=m.employee_id where m.org=$1 and m.branch=$2 and m.id::text=any(j.team)) as people from (" +
				jobs +
				") j where $3 or $4=any(j.team) order by day desc",
			[...scope, admin, u.id],
		);
		const tasks = await rows(
			"select * from showroom_ops.task where job=any($1::uuid[]) and ($2 or worker=$3) order by revision desc",
			[work.map((j) => j.id), admin, u.id],
		);
		return { work, tasks, self: u.id };
	}
	if (section === "settings") {
		active("notifications");
		allow(admin);
		return {
			demoOnly: process.env.DEMO_HOST === "render",
			browserPush: !!process.env.PUSH_PUBLIC && pushAvailable,
			policy: (await preference("delivery-policy")) ?? inboxOnly,
			settings: await rows(
				"select subject,data from showroom_ops.preference where subject not like 'consent:%' and subject<>'delivery-policy'",
			),
			deliveries: await rows(
				"select id,recipient,channel,actor,event,status,reason,attempts,created,quote,(select jsonb_agg(jsonb_build_object('status',a.status,'created',a.created,'reason',a.reason) order by a.created) from showroom_ops.attempt a where a.delivery=d.id) as log from showroom_ops.delivery d order by created desc limit 500",
			),
		};
	}
	if (section === "quotes") {
		active("quotes");
		allow(customer || (await order()));
		const quotes = await rows(
			"select * from showroom_ops.quote where " +
				(customer
					? "customer=$1 and not revoked and expires>now()"
					: admin
						? "true"
						: "actor=$1") +
				" order by created desc",
			admin ? [] : [u.id],
		);
		if (customer)
			return {
				quotes: quotes.map(({ id, data, created, expires }) => ({
					id,
					data,
					created,
					expires,
				})),
				consent: (await preference("consent:" + u.id))?.via ?? [],
			};
		return {
			quotes,
			history: await rows(
				"select id,actor,recipient,channel,quote,created,status,attempts,reason from showroom_ops.delivery where quote=any($1::uuid[]) order by created desc",
				[quotes.map((q) => q.id)],
			),
			settings: (await preference("Quotation")) ?? defaults("Quotation"),
		};
	}
	const parsed = actions.safeParse(input);
	if (!parsed.success) throw new BadRequestException();
	const d = parsed.data;
	await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
		u.branch,
	]);
	const audit = async (id: string) => {
		if (customer) {
			await c.query(
				"insert into showroom_ops.consent(org,branch,customer,data) values($1,$2,$3,$4)",
				[...actor, d],
			);
			return { ok: true, id };
		}
		await c.query(
			"insert into audit(org,branch,member,action) values($1,$2,$3,$4)",
			[...scope, customer ? null : u.id, "showroom." + d.action + "." + id],
		);
		return { ok: true, id };
	};
	switch (d.action) {
		case "deliveryPolicy": {
			active("notifications");
			active("free-alerts");
			allow(admin);
			await c.query(
				"insert into showroom_ops.preference(org,branch,subject,data) values($1,$2,'delivery-policy',$3) on conflict(org,branch,subject) do update set data=excluded.data",
				[...scope, d.policy],
			);
			await c.query(
				`update showroom_ops.delivery set status='Cancelled',reason='Disabled by admin' where external_route is not null and status in ('Queued','Retry') and not(case when channel='Push' then $1 when event='Account created' then $2 when event='Task completed' then $3 when event in ('Assigned','Reassigned') then $4 else false end)`,
				[
					d.policy.assignmentPush,
					d.policy.accountEmail,
					d.policy.completionEmail,
					d.policy.assignmentEmail,
				],
			);
			return audit("settings");
		}
		case "notifyPush": {
			const address =
				d.token && typeof d.token === "object"
					? JSON.stringify(d.token)
					: d.token;
			active("notifications");
			active("free-alerts");
			allow(!customer && sessionTag);
			if (d.token) {
				active("push");
				allow(pushAvailable);
				valid(
					typeof d.token === "object"
						? !!process.env.PUSH_PUBLIC
						: !process.env.PUSH_PUBLIC,
				);
				allow((await preference("delivery-policy"))?.assignmentPush);
			}
			await c.query(
				"delete from showroom_ops.destination where channel='Push' and ((recipient=$1 and session_tag=$2) or address=$3)",
				[u.id, sessionTag, address],
			);
			if (d.token)
				await c.query(
					"insert into showroom_ops.destination(org,branch,recipient,customer,channel,address,session_tag) values($1,$2,$3,false,'Push',$4,$5)",
					[...actor, address, sessionTag],
				);
			return audit(d.token ? "enabled" : "disabled");
		}
		case "partner": {
			active("referrals");
			allow(admin || (!d.id && (await order())));
			const r = d.id
				? await rows(
						"update showroom_ops.partner set data=$2 where id=$1 returning id",
						[d.id, d.data],
					)
				: await rows(
						"insert into showroom_ops.partner(org,branch,data) values($1,$2,$3) returning id",
						[...scope, d.data],
					);
			allow(r.length);
			return audit(r[0].id);
		}
		case "attach": {
			active("referrals");
			allow(await order());
			const r = await rows(
				`insert into showroom_ops.referral(org,branch,actor,job,partner) select j.org,j.branch,$1,j.id,p.id from identity_service.record j cross join showroom_ops.partner p where j.id=$2 and j.kind='job' and ($3 or j.actor=$1 and not exists(select 1 from identity_service.record where reference=j.id and kind='complete')) and p.id=$4 and p.data->>'active'='true' on conflict do nothing returning job`,
				[u.id, d.job, admin, d.partner],
			);
			if (!r.length) {
				const existing = await rows(
					"select 1 from showroom_ops.referral where job=$1 and partner=$2 and (actor=$3 or $4)",
					[d.job, d.partner, u.id, admin],
				);
				if (!existing.length) throw new ConflictException();
			}
			return audit(d.job);
		}
		case "task": {
			active("tasks");
			allow(!customer);
			const j = (await rows(jobs + " and j.id=$1", [d.job]))[0];
			allow(
				j &&
					!j.complete &&
					j.team.includes(d.worker) &&
					(admin || d.worker === u.id),
			);
			const old = (
				await rows(
					"select * from showroom_ops.task where job=$1 and worker=$2 order by revision desc limit 1",
					[d.job, d.worker],
				)
			)[0];
			if ((old?.revision ?? 0) !== d.revision || old?.status === "Completed")
				throw new ConflictException();
			allow(
				admin ||
					(["In progress", "Completed"].includes(d.status) &&
						old?.status !== "Cancelled" &&
						d.description === (old?.description ?? j.service)),
			);
			valid(old?.status !== d.status || old?.description !== d.description);
			await c.query(
				"insert into showroom_ops.task(org,branch,actor,job,worker,revision,description,status) values($1,$2,$3,$4,$5,$6,$7,$8)",
				[...actor, d.job, d.worker, d.revision + 1, d.description, d.status],
			);
			if (d.status === "Completed")
				await enqueue(c, u, d.job, "Task completed", undefined, d.description);
			else if (admin && d.status === "Assigned")
				await enqueue(c, u, d.job, "Assigned", [d.worker], d.description);
			return audit(d.job);
		}
		case "read":
			active("notifications");
			if (customer) {
				active("free-alerts");
				await c.query(
					"update showroom_ops.customer_notice set seen=$1 where recipient=$2 and ($3::uuid is null or id=$3)",
					[d.seen, u.id, d.id],
				);
				return { ok: true };
			}
			await c.query(
				"update showroom_ops.notice set seen=$1 where recipient=$2 and ($3::uuid is null or id=$3)",
				[d.seen, u.id, d.id],
			);
			return audit(d.id ?? u.id);
		case "settings":
		case "consent": {
			allow(d.action === "settings" ? admin : customer);
			if (
				enabled("free-alerts") &&
				d.action === "settings" &&
				d.event !== "Quotation"
			)
				valid(!d.via.length);
			active(d.action === "settings" ? "notifications" : "sharing");
			const key = d.action === "settings" ? d.event : "consent:" + u.id;
			await c.query(
				"insert into showroom_ops.preference(org,branch,subject,data) values($1,$2,$3,$4) on conflict(org,branch,subject) do update set data=excluded.data",
				[...scope, key, d],
			);
			await c.query(
				"update showroom_ops.delivery set status='Cancelled' where status in ('Queued','Retry') and " +
					(customer ? "recipient=$1" : "event=$1") +
					" and external_route is null and not(channel=any($2::text[]))",
				[customer ? u.id : key, d.via],
			);
			return audit(key);
		}
		case "quote": {
			active("quotes");
			allow(await order());
			const a = (
				await rows(
					"select name from identity_service.customer where org=$1 and branch=$2 and id=$3 and active",
					[...scope, d.customer],
				)
			)[0];
			allow(a);
			const brand = await branding(c);
			const contact = (
				await rows(
					"select published from identity_service.content where id='contact'",
				)
			)[0]?.published;
			const data = {
				vehicleId: d.vehicleId,
				customer: a.name,
				showroom: brand.name || u.showroom,
				contact: contact?.mobile || contact?.email || contact?.address || "",
				lines: d.lines,
				vehicle: d.vehicle,
				total: decimalValue(totalBill(d.lines)),
			};
			await c.query(
				"insert into showroom_ops.quote(org,branch,actor,id,customer,data) values($1,$2,$3,$4,$5,$6)",
				[...actor, d.id, d.customer, data],
			);
			return audit(d.id);
		}
		case "manual":
		case "revoke":
		case "send": {
			active("sharing");
			allow(await order());
			const q = (
				await rows(
					"select * from showroom_ops.quote where id=$1 and (actor=$2 or $3) and not revoked and expires>now()",
					[d.id, u.id, admin],
				)
			)[0];
			allow(q);
			if (d.action === "revoke") {
				await c.query(
					"update showroom_ops.quote set revoked=true where id=$1",
					[d.id],
				);
				await c.query(
					"update showroom_ops.delivery set status='Cancelled' where quote=$1 and status in ('Queued','Retry')",
					[d.id],
				);
				return audit(d.id);
			}
			const settings = (await preference("Quotation")) ?? defaults("Quotation"),
				consent = await preference("consent:" + q.customer);
			const a = (
				await rows(
					"select a.email,p.data from identity_service.customer a left join identity_service.profile p on p.person=a.id where a.org=$1 and a.branch=$2 and a.id=$3 and a.active",
					[...scope, q.customer],
				)
			)[0];
			allow(a);
			const body = quoteMessage(
				q.data,
				q.id,
				settings.template,
				process.env.WEB_ORIGIN || "http://localhost:3000",
			);
			if (d.action === "manual") {
				allow(
					settings.via.includes("WhatsApp") &&
						consent?.via.includes("WhatsApp"),
				);
				const digits = String(a.data?.mobile || "").replace(/[^0-9]/g, "");
				const address = /^[6-9]\d{9}$/.test(digits) ? "91" + digits : digits;
				valid(/^[1-9][0-9]{10,14}$/.test(address));
				await c.query(
					"insert into showroom_ops.delivery(org,branch,actor,request,quote,recipient,channel,event,address,body,status) values($1,$2,$3,$4,$5,$6,'WhatsApp','Quotation',$7,$8,'Manual draft') on conflict do nothing",
					[...actor, d.request, d.id, q.customer, address, body],
				);
				await audit(d.id);
				return {
					url: "https://wa.me/" + address + "?text=" + encodeURIComponent(body),
				};
			}
			for (const channel of d.via) {
				allow(settings.via.includes(channel) && consent?.via.includes(channel));
				const address =
					channel === "Email"
						? a.email
						: channel === "SMS"
							? a.data?.mobile
							: a.data?.mobile;
				valid(address);
				await c.query(
					"insert into showroom_ops.delivery(org,branch,actor,request,quote,recipient,channel,event,address,body) values($1,$2,$3,$4,$5,$6,$7,'Quotation',$8,$9) on conflict do nothing",
					[...actor, d.request, d.id, q.customer, channel, address, body],
				);
			}
			return audit(d.id);
		}
		case "retry":
			allow(admin);
			active("notifications");
			allow(
				(
					await rows(
						"update showroom_ops.delivery set status='Queued',available=now() where id=$1 and quote is null and status='Failed' returning id",
						[d.id],
					)
				).length,
			);
			return audit(d.id);
		default: {
			active("commissions");
			allow(admin);
			const r = (await rows(referrals + " where j.id=$1", [d.job]))[0];
			allow(r);
			if (
				d.action === "pay" &&
				(
					await rows(
						"select 1 from showroom_ops.finance where data->>'action'='pay' and lower(data->>'reference')=lower($1)",
						[d.reference],
					)
				).length
			)
				throw new ConflictException();
			if (r.history.length !== d.revision) throw new ConflictException();
			const data = finance(r, d);
			await c.query(
				"insert into showroom_ops.finance(org,branch,actor,job,revision,request,data) values($1,$2,$3,$4,$5,$6,$7)",
				[...actor, d.job, d.revision + 1, d.request, data],
			);
			return audit(d.job);
		}
	}
}
type Financial = {
	total: string;
	received: string;
	history: {
		action: string;
		paid: string;
		amount: string;
		rate: string;
		base: string;
		status: string;
		refund: string;
	}[];
};
type Decision = Extract<
	ReturnType<typeof actions.parse>,
	{
		action:
			| "propose"
			| "approve"
			| "pay"
			| "hold"
			| "cancel"
			| "decline"
			| "refund"
			| "cancelOrder";
	}
>;
export function finance(r: Financial, d: Decision) {
	const old = r.history.at(-1);
	let status = old?.status ?? "Pending",
		base = old?.base ?? "0",
		rate = old?.rate ?? "0",
		paid = old?.paid ?? "0",
		refund = old?.refund ?? "0";
	const total = cents(r.total ?? "0");
	const settled = cents(r.received) >= total && total > 0n;
	if (d.action === "refund" || d.action === "cancelOrder") {
		valid(d.notes);
		if (d.action === "refund") {
			valid(
				d.amount &&
					cents(d.amount) > 0n &&
					cents(refund) + cents(d.amount) <= total,
			);
			refund = decimalValue(cents(refund) + cents(d.amount ?? "0"));
		}
		status = "Adjustment required";
	} else if (d.action === "propose") {
		base = d.amount ?? "0";
		rate = d.rate ?? "0";
		valid(
			cents(base) > 0n &&
				cents(base) <= total - cents(refund) &&
				cents(rate) > 0n &&
				cents(rate) <= 10000n &&
				cents(commission(base, rate)) > 0n,
		);
		valid(
			!r.history.some((e) => e.action === "cancelOrder") &&
				cents(commission(base, rate)) >= cents(paid),
		);
		status = "Pending";
	} else if (d.action === "approve") {
		valid(status === "Pending" && old?.action === "propose" && settled);
		status =
			cents(paid) === cents(commission(base, rate)) ? "Paid" : "Approved";
	} else if (d.action === "pay") {
		valid(
			settled &&
				["Approved", "Partially paid"].includes(status) &&
				d.method &&
				d.reference &&
				d.date &&
				d.date <=
					new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
						new Date(),
					),
		);
		const payment = cents(d.amount ?? "0"),
			balance = cents(commission(base, rate)) - cents(paid);
		valid(payment > 0n && payment <= balance);
		paid = decimalValue(cents(paid) + payment);
		status = payment === balance ? "Paid" : "Partially paid";
	} else {
		valid(cents(paid) === 0n && d.notes);
		status =
			d.action === "hold"
				? "On hold"
				: d.action === "cancel"
					? "Cancelled"
					: "Not applicable";
	}
	return {
		...d,
		invoiceTotal: r.total,
		received: r.received,
		status,
		base,
		rate,
		paid,
		refund,
		amount: commission(base, rate),
		payment: d.action === "pay" ? d.amount : undefined,
	};
}
