import { z } from "zod";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { digest, hash } from "../../packages/db/security";
import { login } from "../../packages/validation";
import { randomBytes } from "node:crypto";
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
		await c.query(
			"insert into identity_service.customer(org,branch,email,name,password) values($1,$2,$3,$4,$5)",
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
		await c.query(
			"update identity_service.invite set used=now() where digest=$1",
			[key],
		);
	});
}
export async function directory(c: PoolClient, u: Member) {
	return (
		await c.query(
			`select m.id,e.name,s.email,m.active,'staff' as kind,r.name as role from membership m join employee e on e.id=m.employee_id join staff s on s.id=e.principal join role r on r.id=m.role_id where m.org=$1 and m.branch=$2 and r.name not in ('Owner','Administrator','Studio Admin')
union all select id,name,email,active,'customer','Customer' from identity_service.customer where org=$1 and branch=$2 order by name`,
			[u.org, u.branch],
		)
	).rows;
}
export async function changeAccess(c: PoolClient, u: Member, body: unknown) {
	const parsed = toggle.safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const { id, kind, active } = parsed.data;
	const customer = kind === "customer";
	const result = await c.query(
		customer
			? "update identity_service.customer set active=$1 where id=$2 and org=$3 and branch=$4"
			: "update membership set active=$1 where id=$2 and org=$3 and branch=$4 and role_id in (select id from role where name not in ('Owner','Administrator','Studio Admin'))",
		[active, id, u.org, u.branch],
	);
	if (!result.rowCount) throw new ForbiddenException();
	if (!active) {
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
