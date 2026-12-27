// Offline provisioning only. Feed a one-use secret-manager payload on stdin.
import { Client } from "pg";
import { z } from "zod";
import { TOTP } from "otpauth";
import { hash, seal } from "../../packages/db/security.ts";

const name = z.string().trim().min(1).max(100);
const person = z.strictObject({
	name,
	email: z.string().trim().toLowerCase().email().max(254),
	password: z.string().min(16).max(128),
	secret: z.string().regex(/^[A-Z2-7]{32}$/),
	otp: z.string().regex(/^\d{6}$/),
});
const roles = {
	Owner: [
		"audit.read",
		"roles.read",
		"team.read",
		"catalogue.read",
		"catalogue.write",
		"stock.open",
		"accounts.manage",
		"customers.invite",
		"price.edit",
	],
	Administrator: [
		"team.read",
		"roles.read",
		"catalogue.read",
		"catalogue.write",
		"accounts.manage",
		"customers.invite",
		"price.edit",
	],
	Manager: ["team.read", "catalogue.read", "stock.count", "customers.invite"],
	Inventory: ["catalogue.read", "stock.count", "customers.invite"],
	Sales: ["catalogue.read", "customers.invite"],
	Technician: ["catalogue.read"],
	HR: ["team.read"],
	Accountant: [],
};
export async function bootstrap(db, input) {
	const { organization, showroom, owner, recovery } = z
		.strictObject({
			organization: name,
			showroom: name,
			owner: person,
			recovery: person,
		})
		.parse(input);
	if (
		owner.email === recovery.email ||
		owner.secret === recovery.secret ||
		owner.password === recovery.password
	)
		throw Error("Independent credentials required");
	const now = Date.now();
	const users = await Promise.all(
		[owner, recovery].map(async (u) => {
			const otp = new TOTP({ secret: u.secret });
			if (otp.validate({ token: u.otp, timestamp: now, window: 0 }) !== 0)
				throw Error("Invalid code");
			return {
				email: u.email,
				name: u.name,
				password: await hash(u.password),
				factor: seal(u.secret),
			};
		}),
	);
	const id = async (sql, ...args) =>
		(await db.query(sql + " returning id", args)).rows[0].id;
	await db.query("begin");
	try {
		await db.query("lock table organization,staff in exclusive mode");
		if (
			(
				await db.query(
					"select 1 from organization union all select 1 from staff limit 1",
				)
			).rowCount
		)
			throw Error("Database already provisioned");
		const org = await id(
			"insert into organization(name) values($1)",
			organization,
		);
		const branch = await id(
			"insert into showroom(org,name) values($1,$2)",
			org,
			showroom,
		);
		await db.query(
			"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
			[org, branch],
		);
		for (const [role, codes] of Object.entries(roles)) {
			const rid = await id(
				"insert into role(org,name,privileged) values($1,$2,$3)",
				org,
				role,
				["Owner", "Administrator", "Manager", "HR"].includes(role),
			);
			for (const code of ["workspace.read", ...codes]) {
				await db.query(
					"insert into permission(code) values($1) on conflict do nothing",
					[code],
				);
				await db.query(
					"insert into role_permission(org,role_id,code) values($1,$2,$3)",
					[org, rid, code],
				);
			}
			if (role !== "Owner" && role !== "Administrator") continue;
			const u = users[role === "Owner" ? 0 : 1];
			const staff = await id(
				"insert into staff(email,password,factor,last_step) values($1,$2,$3,$4)",
				u.email,
				u.password,
				u.factor,
				Math.floor(now / 30000),
			);
			const employee = await id(
				"insert into employee(org,principal,name) values($1,$2,$3)",
				org,
				staff,
				u.name,
			);
			const member = await id(
				"insert into membership(org,branch,employee_id,role_id) values($1,$2,$3,$4)",
				org,
				branch,
				employee,
				rid,
			);
			await db.query(
				"insert into audit(org,branch,member,action) values($1,$2,$3,'security.bootstrap')",
				[org, branch, member],
			);
		}
		await db.query("commit");
		return branch;
	} catch (e) {
		await db.query("rollback");
		throw e;
	}
}

if (import.meta.main) {
	let db;
	try {
		if (
			process.stdin.isTTY ||
			!/^[a-f0-9]{64}$/.test(process.env.MFA_KEY ?? "")
		)
			throw Error();
		const url = new URL(process.env.PROVISION_DB);
		if (
			url.searchParams.get("sslmode") !== "verify-full" ||
			process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
		)
			throw Error();
		let body = "";
		for await (const chunk of process.stdin.setEncoding("utf8")) {
			body += chunk;
			if (body.length > 8192) throw Error();
		}
		db = new Client({ connectionString: url.href });
		await db.connect();
		if (!db.connection.stream.authorized) throw Error();
		console.log(
			"PUBLIC_SHOWROOM_ID=" + (await bootstrap(db, JSON.parse(body))),
		);
	} catch {
		console.error(
			"Initialization refused. Verify TLS, empty migrated database, grants and both current authenticator codes.",
		);
		process.exitCode = 1;
	} finally {
		await db?.end();
	}
}
