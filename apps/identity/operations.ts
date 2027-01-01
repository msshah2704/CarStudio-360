import { customerNotice, enqueue, enabled } from "./alerts";
import { z } from "zod";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { directory } from "./accounts";
import {
	operation,
	teamChange,
	customerOrder,
	eligibleOrderStaff,
	siteAction,
	profile,
	cents,
	decimalValue,
	netPay,
	paid,
	totalBill,
	type Workspace,
	type Person,
	type Content,
} from "../../packages/validation/operations";
type User = { id: string; org: string; branch: string; showroom: string };
const guard = (ok: unknown) => {
	if (!ok) throw new BadRequestException();
};
function checkImage(image: string) {
	if (!image) return;
	const bytes = Buffer.from(image, "base64");
	guard(bytes.length >= 32 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9);
}
async function audit(c: PoolClient, u: User, event: string) {
	await c.query(
		"insert into audit(org,branch,member,action) values($1,$2,$3,$4)",
		[u.org, u.branch, u.id, event],
	);
}
async function lock(c: PoolClient, u: User) {
	await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
		u.branch,
	]);
}
export async function publicScope(c: PoolClient) {
	const configured = process.env.PUBLIC_SHOWROOM_ID;
	if (!configured && process.env.WEB_ORIGIN?.startsWith("https://"))
		return false;
	const branch = configured
		? await c.query("select org,id as branch from showroom where id=$1", [
				z.uuid().parse(configured),
			])
		: await c.query(
				"select m.org,m.branch from identity_service.local_owner_setup s join membership m on m.id=s.member order by m.id limit 1",
			);
	if (!branch.rowCount) return false;
	const { org, branch: id } = branch.rows[0];
	await c.query(
		"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
		[org, id],
	);
	return true;
}
export async function branding(c: PoolClient, guest = false) {
	if (guest && !(await publicScope(c))) return { version: 0 };
	const r = await c.query(
		"select published,version from identity_service.content where id='branding'",
	);
	return r.rowCount
		? { ...r.rows[0].published, version: r.rows[0].version }
		: { version: 0 };
}
export async function saveBrand(c: PoolClient, u: User, body: unknown) {
	const parsed = z
		.strictObject({
			version: z.int().nonnegative(),
			name: z
				.string()
				.trim()
				.max(48)
				.regex(/^[^\p{Cc}]*$/u)
				.default(""),
			logoSize: z
				.union([z.int().min(24).max(160), z.enum(["standard", "large"])])
				.optional(),
			showName: z.boolean().optional(),
			logo: z
				.string()
				.max(88000)
				.regex(/^[a-zA-Z0-9+/]*={0,2}$/),
		})
		.safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const { version, ...brand } = parsed.data;
	const { logo } = brand;
	if (!brand.name && !logo) throw new BadRequestException();
	if (logo) {
		const b = Buffer.from(logo, "base64");
		guard(
			b.length >= 45 &&
				b.subarray(0, 16).toString("hex") ===
					"89504e470d0a1a0a0000000d49484452" &&
				b.readUInt32BE(16) > 0 &&
				b.readUInt32BE(16) <= 768 &&
				b.readUInt32BE(20) > 0 &&
				b.readUInt32BE(20) <= 768 &&
				b.subarray(-8).toString("hex") === "49454e44ae426082",
		);
	}
	await lock(c, u);
	const current = await branding(c);
	if (current.version !== version) throw new ConflictException();
	await c.query(
		"insert into identity_service.content(org,branch,id,draft,published) values($1,$2,'branding',$3,$3) on conflict(org,branch,id) do update set draft=excluded.draft,published=excluded.published,version=identity_service.content.version+1",
		[u.org, u.branch, brand],
	);
	await audit(c, u, "branding.update");
	return { ...brand, version: version + 1 };
}
export async function publicSite(c: PoolClient) {
	if (!(await publicScope(c))) return [];
	return (
		await c.query(
			"select id,published as data from identity_service.content where published is not null and id<>'branding' order by id",
		)
	).rows;
}
export async function content(c: PoolClient) {
	return (
		await c.query(
			"select id,draft,published,version from identity_service.content where id<>'branding' order by id",
		)
	).rows;
}
export async function updateSite(c: PoolClient, u: User, body: unknown) {
	const order = z
		.strictObject({
			order: z
				.array(z.strictObject({ id: z.uuid(), version: z.int().positive() }))
				.max(1000),
		})
		.safeParse(body);
	if (order.success) {
		await lock(c, u);
		for (const [i, p] of order.data.order.entries()) {
			const r = await c.query(
				"update identity_service.content set draft=jsonb_set(draft,'{position}',to_jsonb($3::int)),published=jsonb_set(published,'{position}',to_jsonb($3::int)),version=version+1 where id=$1 and version=$2 and draft->>'type'='image'",
				[p.id, p.version, i + 1],
			);
			if (!r.rowCount) throw new ConflictException();
		}
		await audit(c, u, "cms.order");
		return { ok: true };
	}
	const result = siteAction.safeParse(body);
	if (!result.success) throw new BadRequestException();
	const { id, version, action, data } = result.data;
	guard(
		id === "about" || id === "contact"
			? id === data.type
			: data.type === "image" && data.image,
	);
	checkImage(data.image);
	await lock(c, u);
	const old = (
		await c.query(
			"select version,published from identity_service.content where id=$1",
			[id],
		)
	).rows[0];
	if ((old?.version ?? 0) !== version) throw new ConflictException();
	if (action === "delete") {
		guard(data.type === "image" && old);
		await c.query("delete from identity_service.content where id=$1", [id]);
	} else {
		const live =
			action === "publish" ? data : action === "save" ? old?.published : null;
		await c.query(
			`insert into identity_service.content(org,branch,id,draft,published) values($1,$2,$3,$4,$5)
on conflict(org,branch,id) do update set draft=excluded.draft,published=excluded.published,version=identity_service.content.version+1`,
			[u.org, u.branch, id, data, live ?? null],
		);
	}
	await audit(c, u, `cms.${action}.${id}`);
	return { ok: true };
}
export async function workspace(c: PoolClient, u: User): Promise<Workspace> {
	const accounts = await directory(c, u);
	const profiles = (
		await c.query(`select person,data,version from identity_service.profile`)
	).rows;
	const dates = (
		await c.query(
			"select id,registered::text from identity_service.customer where org=$1 and branch=$2",
			[u.org, u.branch],
		)
	).rows;
	const roles = (
		await c.query(
			"select r.name,array_agg(p.code) as grants from role r join role_permission p on r.id=p.role_id where r.org=$1 group by r.name",
			[u.org],
		)
	).rows;
	const people = accounts.map((a) => {
		const p = profiles.find((p) => p.person === a.id);
		return {
			...a,
			permissions: roles.find((r) => r.name === a.role)?.grants || [],
			registered: dates.find((d) => d.id === a.id)?.registered || null,
			version: p?.version || 0,
			profile:
				p?.data ||
				profile.parse({
					name: a.name,
					code: `${a.kind === "staff" ? "EMP" : "CUS"}-${a.id.slice(0, 8).toUpperCase()}`,
				}),
		} as Person;
	});
	const entries = (
		await c.query(
			`select r.id, r.data || case when r.kind='job' then jsonb_build_object('workers',coalesce(t.workers,'{}'::uuid[]),'teamRevision',coalesce(t.revision,0)) else '{}'::jsonb end as data
from identity_service.record r left join identity_service.current_team t on t.org=r.org and t.branch=r.branch and t.job=r.id order by r.created,r.id`,
		)
	).rows.map((r) => ({ ...r.data, id: r.id }));
	return { people, entries };
}
export async function record(
	c: PoolClient,
	u: User,
	body: unknown,
	orderLines?: string,
	orderRequest?: string,
) {
	const result = operation.or(teamChange).safeParse(body);
	if (!result.success) throw new BadRequestException();
	const d = result.data;
	await lock(c, u);
	const { people, entries } = await workspace(c, u);
	function account(id: string, kind: string) {
		const a = people.find((p) => p.id === id && p.kind === kind);
		if (!a) throw new ForbiddenException();
		return a;
	}
	function validateWorkers(workers: string[], lead: string, assistant: string) {
		for (const worker of workers)
			guard(
				worker !== lead &&
					worker !== assistant &&
					account(worker, "staff").active,
			);
	}
	async function assign(job: string, revision: number, workers: string[]) {
		await c.query(
			"insert into identity_service.job_team(org,branch,job,revision,workers,actor) values($1,$2,$3,$4,$5,$6)",
			[u.org, u.branch, job, revision + 1, workers, u.id],
		);
		await audit(c, u, `job.workers.${job}.${revision + 1}`);
	}
	if (d.kind === "workers") {
		const job = entries.find((e) => e.id === d.job);
		if (job?.kind !== "job") throw new ForbiddenException();
		if (
			job.teamRevision !== d.revision ||
			entries.some((e) => e.kind === "complete" && e.reference === job.id)
		)
			throw new ConflictException();
		validateWorkers(d.workers, job.lead, job.assistant);
		await assign(job.id, d.revision, d.workers);
		const old = job.workers ?? [];
		if (enabled("free-alerts"))
			await c.query(
				"update showroom_ops.delivery set status='Cancelled',reason='Work reassigned' where assigned_job=$1 and recipient=any($2::uuid[]) and status in ('Queued','Retry')",
				[job.id, old.filter((id) => !d.workers.includes(id))],
			);
		await enqueue(
			c,
			u,
			job.id,
			old.length ? "Reassigned" : "Assigned",
			d.workers.filter((id) => !old.includes(id)),
		);
		await enqueue(
			c,
			u,
			job.id,
			"Removed",
			old.filter((id) => !d.workers.includes(id)),
		);
		return { ok: true, id: job.id };
	}
	const ref =
		"reference" in d && d.reference
			? entries.find((e) => e.id === d.reference)
			: undefined;
	const id =
		"person" in d ? d.person : ref && "person" in ref ? ref.person : null;
	const extra: Record<string, unknown> = orderLines ? { orderLines } : {};
	if (orderRequest) extra.orderRequest = orderRequest;
	let kind: string = d.kind;
	let data: object = d;
	let day = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Kolkata",
	}).format(new Date());
	try {
		if (d.kind === "profile") {
			const old = people.find((p) => p.id === d.person);
			if (!old) throw new ForbiddenException();
			if (
				old.version !== d.version ||
				people.some(
					(p) =>
						p.id !== old.id &&
						p.profile.code.toLowerCase() === d.data.code.toLowerCase(),
				)
			)
				throw new ConflictException();
			const p = d.data;
			if (
				p.orderAdmin &&
				(old.kind !== "staff" || !eligibleOrderStaff(old.role))
			)
				throw new ForbiddenException();
			if (Boolean(p.orderAdmin) !== Boolean(old.profile.orderAdmin))
				await audit(
					c,
					u,
					`orders.access.${p.orderAdmin ? "grant" : "revoke"}.${id}`,
				);
			checkImage(p.image);
			guard(netPay(p) >= 0);
			await c.query(
				"insert into identity_service.profile(org,branch,person,data) values($1,$2,$3,$4) on conflict(org,branch,person) do update set data=excluded.data,version=identity_service.profile.version+1",
				[u.org, u.branch, id, p],
			);
			await c.query(
				old.kind === "customer"
					? "update identity_service.customer set name=$1 where id=$2 and org=$3 and branch=$4"
					: "update employee set name=$1 where id=(select employee_id from membership where id=$2 and org=$3 and branch=$4)",
				[p.name, id, u.org, u.branch],
			);
			await audit(c, u, `profile.save.${id}`);
			if (
				old.kind === "customer" ||
				!["salary", "allowances", "commission", "deductions"].some(
					(k) => p[k as "salary"] !== old.profile[k as "salary"],
				)
			)
				return { ok: true };
			kind = "salary";
			data = {
				kind,
				person: id,
				day,
				salary: p.salary,
				allowances: p.allowances,
				commission: p.commission,
				deductions: p.deductions,
			};
		} else {
			day = d.day;
			if (d.kind === "job") {
				validateWorkers(d.workers ?? [], d.lead, d.assistant);
				data = { ...d, workers: undefined };
				guard(
					account(d.person, "customer").active &&
						account(d.lead, "staff").active,
				);
				guard(
					d.assistant
						? d.assistant !== d.lead &&
								account(d.assistant, "staff").active &&
								d.share > 0 &&
								d.share < 100
						: d.share === 0,
				);
			}
			if (d.kind === "activity") account(d.person, "customer");
			if (d.kind === "complete" || d.kind === "paid")
				guard(
					ref?.kind === (d.kind === "paid" ? "payslip" : "job") &&
						day >= ref.day,
				);
			if (d.kind === "complete" && ref?.kind === "job") {
				if (
					entries.some((e) => e.kind === "complete" && e.reference === ref.id)
				)
					throw new ConflictException();
				if (
					!entries.some((e) => e.kind === "invoice" && e.reference === ref.id)
				) {
					if (!d.billingLines) throw new BadRequestException();
					await record(c, u, {
						kind: "invoice",
						reference: ref.id,
						person: ref.person,
						vehicle: ref.vehicle,
						day,
						number:
							"INV-" +
							day.replaceAll("-", "") +
							"-" +
							ref.id.slice(0, 13).toUpperCase(),
						taxType: "Non-GST",
						lines: d.billingLines,
						notes: "",
					});
				}
				data = { kind: "complete", reference: ref.id, day };
			}
			if (d.kind === "payment") {
				if (ref?.kind !== "invoice") throw new BadRequestException();
				guard(
					day >= ref.day &&
						cents(d.amount) > 0 &&
						paid(entries, ref.id) + cents(d.amount) <= totalBill(ref.lines),
				);
			}
			if (d.kind === "invoice" || d.kind === "payslip") {
				const a = account(
					d.person,
					d.kind === "invoice" ? "customer" : "staff",
				);
				const p = a.profile;
				const site = (
					await c.query(
						"select published from identity_service.content where id='contact'",
					)
				).rows[0]?.published as Content | undefined;
				extra.snapshot = {
					name: a.name,
					code: p.code,
					email: a.email,
					mobile: p.mobile,
					address: p.address,
					gstin: p.gstin,
					showroom: u.showroom,
					businessAddress: site?.address || "",
					businessPhone: site?.mobile || "",
				};
				if (d.kind === "invoice") {
					guard(
						!d.reference ||
							(ref?.kind === "job" &&
								ref.person === id &&
								ref.vehicle === d.vehicle &&
								ref.day <= day),
					);
					guard(
						totalBill(d.lines) > 0 &&
							(d.taxType === "GST" ||
								d.lines.every((l) => cents(l.tax) === 0n)),
					);
					extra.total = decimalValue(totalBill(d.lines));
				} else {
					guard(netPay(p) > 0);
					extra.total = decimalValue(netPay(p));
					extra.pay = {
						salary: p.salary,
						allowances: p.allowances,
						commission: p.commission,
						deductions: p.deductions,
					};
				}
			}
		}
		const row = await c.query(
			"insert into identity_service.record(org,branch,kind,person,reference,day,data,actor) values($1,$2,$3,$4,$5,$6,$7,$8) returning id",
			[
				u.org,
				u.branch,
				kind,
				id,
				ref?.id || null,
				day,
				{ ...data, ...extra },
				u.id,
			],
		);
		if (d.kind === "job" && d.workers?.length)
			await assign(row.rows[0].id, 0, d.workers);
		if (d.kind === "job") {
			await enqueue(c, u, row.rows[0].id, "Created");
			await enqueue(
				c,
				u,
				row.rows[0].id,
				"Assigned",
				[d.lead, d.assistant, ...(d.workers ?? [])].filter(
					(id) => id && id !== u.id,
				),
			);
		}
		if (id) await customerNotice(c, u, id, d.kind);
		if (d.kind === "complete") await enqueue(c, u, d.reference, "Completed");
		await audit(c, u, `${kind}.record.${row.rows[0].id}`);
		return { ok: true, id: row.rows[0].id };
	} catch (e) {
		if ((e as { code?: string }).code === "23505")
			throw new ConflictException();
		throw e;
	}
}

import {
	directoryPage,
	packPage,
	employeeColumns,
	customerColumns,
	type Col,
} from "../../packages/validation/reports";
export async function lookup(c: PoolClient, u: User, body: unknown) {
	const parsed = z
		.strictObject({
			staff: z.boolean(),
			filters: z.record(z.string(), z.string().max(250)),
			page: z.int().nonnegative(),
			desc: z.boolean(),
			sort: z.string(),
			exportAll: z.boolean(),
		})
		.safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const { staff, sort, exportAll } = parsed.data;
	guard(Object.hasOwn(staff ? employeeColumns : customerColumns, sort));
	if (exportAll)
		await audit(c, u, staff ? "employee.export" : "customer.export");
	return {
		page: packPage(
			directoryPage(await workspace(c, u), {
				...parsed.data,
				sort: sort as Col,
			}),
		),
	};
}

export async function documentData(c: PoolClient, u: User, body: unknown) {
	const parsed = z.strictObject({ id: z.uuid() }).safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const id = parsed.data.id;
	const rows = (
		await c.query(
			"select id,data from identity_service.record where (id=$1 and kind in ('invoice','payslip')) or (reference=$1 and kind in ('payment','paid')) order by day,created",
			[id],
		)
	).rows;
	const document = rows.find((r) => r.id === id);
	if (!document) throw new ForbiddenException();
	await audit(c, u, `document.download.${id}`);
	return {
		document: { ...document.data, id },
		entries: rows
			.filter((r) => r.id !== id)
			.map((r) => ({ ...r.data, id: r.id })),
	};
}

// Scope by assignment before joining bills. A customer may visit several employees.
export async function staffCustomers(c: PoolClient, u: User) {
	const result = await c.query(
		`
 select j.person as customer, a.name, j.id, j.day::text as day,
 coalesce(j.data->>'orderLines',j.data->>'service') as service, j.data->>'vehicle' as vehicle,
 case when j.data->>'lead'=$3 then 'Lead' when j.data->>'assistant'=$3 then 'Assistant' else 'Worker' end as responsibility,
 done.id is not null as completed, i.day::text as "billDate",
 i.data->>'number' as number, i.data->>'total' as total,
 (select coalesce(sum((p.data->>'amount')::numeric),0)::text from identity_service.record p
 where p.org=j.org and p.branch=j.branch and p.kind='payment' and p.reference=i.id) as received,
 (select string_agg(l->>'name', ', ') from jsonb_array_elements(i.data->'lines') l) as items
 from identity_service.record j
 left join identity_service.current_team t on t.org=j.org and t.branch=j.branch and t.job=j.id
 join identity_service.customer a on a.org=j.org and a.branch=j.branch and a.id=j.person
 left join identity_service.record i on i.org=j.org and i.branch=j.branch and i.kind='invoice'
 and i.reference=j.id and i.person=j.person
 left join identity_service.record done on done.org=j.org and done.branch=j.branch
 and done.kind='complete' and done.reference=j.id
 where j.org=$1 and j.branch=$2 and j.kind='job'
 and (j.data->>'lead'=$3 or j.data->>'assistant'=$3 or $3::text=any(t.workers::text[]))
 order by j.day desc,j.created desc,j.id`,
		[u.org, u.branch, u.id],
	);
	await audit(c, u, "staff.customers.read");
	return result.rows;
}

type OrderUser = User & { role: string; permissions: string[] };
export async function orderAccess(c: PoolClient, u: OrderUser) {
	if (u.role === "Customer" || u.role === "Technician") return false;
	if (u.permissions.includes("accounts.manage")) return true;
	if (!eligibleOrderStaff(u.role)) return false;
	const r = await c.query(
		"select 1 from identity_service.profile where org=$1 and branch=$2 and person=$3 and data->'orderAdmin'='true'::jsonb",
		[u.org, u.branch, u.id],
	);
	return r.rowCount === 1;
}
export async function orderCustomers(c: PoolClient, u: OrderUser) {
	if (!(await orderAccess(c, u))) throw new ForbiddenException();
	const rows = await c.query(
		`select a.id,a.name,coalesce(p.data->>'code',left(a.id::text,8)) as code from identity_service.customer a left join identity_service.profile p on p.org=a.org and p.branch=a.branch and p.person=a.id where a.org=$1 and a.branch=$2 and a.active order by a.name,a.id`,
		[u.org, u.branch],
	);
	await audit(c, u, "orders.customers.read");
	return rows.rows;
}
export async function placeOrder(c: PoolClient, u: OrderUser, body: unknown) {
	if (u.role === "Customer") throw new ForbiddenException();
	await lock(c, u);
	if (!(await orderAccess(c, u))) throw new ForbiddenException();
	const parsed = customerOrder.safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const { person, vehicle, items, request, partner } = parsed.data;
	if (request) {
		const existing = (
			await c.query(
				"select id,person,data from identity_service.record where kind='job' and actor=$1 and data->>'orderRequest'=$2",
				[u.id, request],
			)
		).rows[0];
		if (existing) {
			if (existing.person !== person || existing.data.vehicle !== vehicle)
				throw new ConflictException();
			return { ok: true, id: existing.id, linked: false };
		}
	}
	const lines = items.map((i) => i.name + " × " + i.quantity).join(", ");
	const day = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Kolkata",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
	const result = await record(
		c,
		u,
		{
			kind: "job",
			person,
			vehicle,
			lead: u.id,
			assistant: "",
			share: 0,
			day,
			service:
				lines.length <= 160
					? lines
					: `Customer order · ${items.length} upgrades`,
			notes: lines.length <= 160 ? "" : lines,
		},
		lines.length > 160 ? lines : undefined,
		request,
	);
	if (!partner) return result;
	if (!enabled("referrals")) return { ...result, linked: false };
	await c.query("savepoint referral_link");
	try {
		const linked = await c.query(
			"insert into showroom_ops.referral(org,branch,actor,job,partner) select $1,$2,$3,$4,id from showroom_ops.partner where id=$5 and data->>'active'='true'",
			[u.org, u.branch, u.id, result.id, partner],
		);
		if (linked.rowCount) await audit(c, u, "showroom.attach." + result.id);
		await c.query("release referral_link");
		return { ...result, linked: !!linked.rowCount };
	} catch {
		await c.query("rollback to referral_link");
		return { ...result, linked: false };
	}
}
