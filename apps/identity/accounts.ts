import { randomBytes } from "node:crypto";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { z } from "zod";
import { digest, hash } from "../../packages/db/security";
import { accountCreated, enabled } from "./alerts";
import { login } from "../../packages/validation";

type Member = { id: string; org: string; branch: string };
export const invitation = z.strictObject({
	kind: z.literal("customer"),
	email: login.shape.email,
});
export const staffDetails = z.strictObject({
	email: login.shape.email,
	name: z.string().trim().min(1).max(80),
	password: z.string().min(12).max(128),
});
export const registration = staffDetails.extend({
	kind: z.literal("customer"),
	code: z
		.string()
		.trim()
		.regex(/^[a-f0-9]{24}$/),
});
export const passwordChange = z.strictObject({
	current: login.shape.password,
	password: staffDetails.shape.password.optional(),
	email: login.shape.email.optional(),
});
const toggle = z.strictObject({
	id: z.uuid(),
	kind: z.enum(["staff", "customer"]),
	active: z.boolean(),
});
export async function invite(
	c: PoolClient,
	u: Member,
	data: z.infer<typeof invitation>,
) {
	const code = randomBytes(12).toString("hex");
	await c.query(
		"insert into identity_service.invite(digest,kind,org,branch,email,issuer,expires) values($1,$2,$3,$4,$5,$6,now()+interval '24 hours')",
		[digest(code), data.kind, u.org, u.branch, data.email, u.id],
	);
	return { code };
}
async function unique(fn: () => Promise<void>) {
	try {
		await fn();
	} catch (e) {
		if ((e as { code?: string }).code === "23505")
			throw new ConflictException();
		throw e;
	}
	return { ok: true };
}
export function createStaff(
	c: PoolClient,
	u: Member,
	d: z.infer<typeof staffDetails>,
) {
	return unique(async () => {
		const staff = (
			await c.query(
				"insert into staff(email,password) values($1,$2) returning id",
				[d.email, await hash(d.password)],
			)
		).rows[0];
		const employee = (
			await c.query(
				"insert into employee(org,principal,name) values($1,$2,$3) returning id",
				[u.org, staff.id, d.name],
			)
		).rows[0];
		const result = await c.query(
			"insert into membership(org,branch,employee_id,role_id) select $1,$2,$3,id from role where org=$1 and name='Inventory' returning id",
			[u.org, u.branch, employee.id],
		);
		if (!result.rowCount) throw new ConflictException();
		await accountCreated(c, u, result.rows[0].id, d.email, false);
	});
}
export async function register(c: PoolClient, d: z.infer<typeof registration>) {
	const key = digest(d.code);
	const ticket = (
		await c.query(
			`select i.org,i.branch,i.issuer from identity_service.invite i join membership m on m.id=i.issuer and m.active and m.branch=i.branch and m.org=i.org where i.digest=$1 and i.kind='customer' and i.email=$2 and i.used is null and i.expires>now() for update of i`,
			[key, d.email],
		)
	).rows[0];
	if (!ticket) throw new ForbiddenException();
	const { org, branch, issuer } = ticket;
	return unique(async () => {
		const created = await c.query(
			"insert into identity_service.customer(org,branch,email,name,password) values($1,$2,$3,$4,$5) returning id",
			[org, branch, d.email, d.name, await hash(d.password)],
		);
		await c.query(
			"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
			[org, branch],
		);
		await c.query(
			"insert into audit(org,branch,member,action) values($1,$2,$3,'register.customer')",
			[org, branch, issuer],
		);
		await accountCreated(
			c,
			{ org, branch, id: issuer },
			created.rows[0].id,
			d.email,
			true,
		);
		await c.query(
			"update identity_service.invite set used=now() where digest=$1",
			[key],
		);
	});
}
export async function directory(c: PoolClient, u: Member) {
	return (
		await c.query(
			`select m.id,m.id=$3 as self,s.factor is not null as enrolled,e.name,s.email,m.active,'staff' as kind,r.name as role from membership m join employee e on e.id=m.employee_id join staff s on s.id=e.principal join role r on r.id=m.role_id where m.org=$1 and m.branch=$2
union all select id,false,false,name,email,active,'customer','Customer' from identity_service.customer where org=$1 and branch=$2 order by name`,
			[u.org, u.branch, u.id],
		)
	).rows;
}
const edit = toggle.omit({ active: true }).extend({
	name: staffDetails.shape.name,
	email: login.shape.email,
	role: z.string().max(50),
	previousRole: z.string().max(50),
});
export async function changeAccess(c: PoolClient, u: Member, body: unknown) {
	const parsed = z.union([toggle, edit]).safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const d = parsed.data;
	const { id, kind } = d;
	const customer = kind === "customer";
	await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
		u.branch,
	]);
	const accounts = await directory(c, u);
	const a = accounts.find((x) => x.id === id && x.kind === kind);
	if (!a) throw new ForbiddenException();
	const active = "active" in d ? d.active : a.active;
	const role = "role" in d ? d.role : a.role;
	const changed = role !== a.role;
	if ((a.self || a.role === "Studio Admin") && (changed || !active))
		throw new ForbiddenException();
	if (
		a.active &&
		a.role === "Owner" &&
		(changed || !active) &&
		!accounts.some((x) => x.active && x.role === "Owner" && x.id !== id)
	)
		throw new ConflictException();
	if (
		changed &&
		(customer || !a.enrolled || !["Owner", "Administrator"].includes(role))
	)
		throw new ForbiddenException();
	if (!customer && active && (changed || !a.active)) {
		// Serialize promotions and restorations across branches. A person with
		// multiple showroom memberships occupies only one administrator seat.
		await c.query("select pg_advisory_xact_lock(hashtextextended($1,1))", [
			u.org,
		]);
		const seats = await c.query(
			`select count(distinct m.employee_id)::int as used
			 from membership m
			 join role_permission p on p.org=m.org and p.role_id=m.role_id
			 where m.org=$1 and m.active and p.code='accounts.manage'
			   and m.employee_id <> (select employee_id from membership
			     where org=$1 and branch=$2 and id=$3)
			   and exists (select 1 from role r join role_permission rp
			     on rp.org=r.org and rp.role_id=r.id
			     where r.org=$1 and r.name=$4 and rp.code='accounts.manage')`,
			[u.org, u.branch, id, role],
		);
		if (seats.rows[0].used >= 3)
			throw new ConflictException("Maximum of three active administrators.");
	}
	let revoke = !active || changed;
	if ("name" in d) {
		if (d.previousRole !== a.role) throw new ConflictException();
		if (d.email !== a.email) {
			if (a.self) throw new ForbiddenException();
			revoke = true;
		}
		await unique(async () => {
			if (customer)
				await c.query(
					"update identity_service.customer set name=$1,email=$2 where id=$3 and org=$4 and branch=$5",
					[d.name, d.email, id, u.org, u.branch],
				);
			else {
				const target = (
					await c.query(
						"select e.id,e.principal from employee e join membership m on e.id=m.employee_id where m.id=$1 and m.org=$2 and m.branch=$3",
						[id, u.org, u.branch],
					)
				).rows[0];
				if (
					(d.email !== a.email || d.name !== a.name) &&
					(
						await c.query(
							"select 1 from membership m join employee e on e.id=m.employee_id where e.principal=$1 and m.id<>$2",
							[target.principal, id],
						)
					).rowCount
				)
					throw new ConflictException();
				await c.query("update employee set name=$1 where id=$2 and org=$3", [
					d.name,
					target.id,
					u.org,
				]);
				if (d.email !== a.email)
					await c.query("update staff set email=$1 where id=$2", [
						d.email,
						target.principal,
					]);
				if (changed)
					await c.query(
						"update membership set role_id=(select id from role where org=$2 and name=$4) where id=$1 and org=$2 and branch=$3",
						[id, u.org, u.branch, role],
					);
			}
			await c.query(
				"update identity_service.profile set data=jsonb_set(data,'{name}',to_jsonb($1::text)),version=version+1 where person=$2 and org=$3 and branch=$4",
				[d.name, id, u.org, u.branch],
			);
		});
	} else {
		await c.query(
			customer
				? "update identity_service.customer set active=$1 where id=$2 and org=$3 and branch=$4"
				: "update membership set active=$1 where id=$2 and org=$3 and branch=$4",
			[active, id, u.org, u.branch],
		);
	}
	await c.query(
		"insert into audit(org,branch,member,action) values($1,$2,$3,$4)",
		[
			u.org,
			u.branch,
			u.id,
			`account.${"name" in d ? "edit" : active ? "restore" : "archive"}.${id}.${a.role}.${role}`,
		],
	);
	if (revoke) {
		if (enabled("free-alerts")) {
			await c.query("delete from showroom_ops.destination where recipient=$1", [
				id,
			]);
			await c.query(
				"update showroom_ops.delivery set status='Cancelled',reason='Account access changed' where recipient=$1 and external_route is not null and status in ('Queued','Retry')",
				[id],
			);
		}

		await c.query(
			customer
				? "delete from identity_service.customer_session where account=$1"
				: "delete from login_session where member=$1",
			[id],
		);
		if (!customer)
			await c.query(
				"update identity_service.invite set used=now() where issuer=$1 and used is null",
				[id],
			);
	}
	return { ok: true };
}
