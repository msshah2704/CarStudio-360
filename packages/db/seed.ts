import { Client } from "pg";
import { Secret } from "otpauth";
import { randomBytes } from "node:crypto";
import { hash, seal } from "./security";
import { writeFileSync } from "node:fs";
const roles: Record<string, string[]> = {
	Owner: ["audit.read", "team.read", "roles.read"],
	Administrator: ["team.read", "roles.read"],
	Manager: ["team.read"],
	Sales: [],
	Technician: [],
	Inventory: [],
	Accountant: [],
	HR: ["team.read"],
};
async function seed() {
	const connectionString = process.env.DATABASE_URL;
	if (
		!connectionString?.startsWith("postgresql://studio:") ||
		new URL(connectionString).hostname !== "127.0.0.1"
	)
		throw Error("Local only");
	const db = new Client({ connectionString });
	await db.connect();
	try {
		await db.query("begin");
		const id = async (sql: string, ...values: (string | null)[]) =>
			(await db.query(`${sql} returning id`, values)).rows[0].id;
		if ((await db.query("select 1 from organization limit 1")).rowCount) return;
		const credentials: Record<string, { password: string; secret: string }> =
			{};
		for (const name of ["North", "South"]) {
			const org = await id("insert into organization(name) values($1)", name);
			const branch = await id(
				"insert into showroom(org,name) values($1,$2)",
				org,
				`${name} Studio`,
			);
			for (const [role, permissions] of Object.entries(roles)) {
				const email = `${role.toLowerCase()}@${name.toLowerCase()}.example`;
				const secret = permissions.length ? new Secret().base32 : "";
				const password = randomBytes(18).toString("hex");
				credentials[email] = { password, secret };
				const principal = await id(
					"insert into staff(email,password,factor) values($1,$2,$3)",
					email,
					await hash(password),
					secret ? seal(secret) : null,
				);
				const employee = await id(
					"insert into employee(org,principal,name) values($1,$2,$3)",
					org,
					principal,
					`${name} ${role}`,
				);
				const rid = await id(
					"insert into role(org,name,privileged) values($1,$2,$3)",
					org,
					role,
					String(Boolean(secret)),
				);
				for (const code of ["workspace.read", ...permissions]) {
					await db.query(
						"insert into permission values($1) on conflict do nothing",
						[code],
					);
					await db.query("insert into role_permission values($1,$2,$3)", [
						org,
						rid,
						code,
					]);
				}
				await db.query(
					"insert into membership(org,branch,employee_id,role_id) values($1,$2,$3,$4)",
					[org, branch, employee, rid],
				);
			}
		}
		writeFileSync(".env.seed", JSON.stringify(credentials, null, 2), {
			mode: 0o600,
			flag: "wx",
		});
		await db.query(`
INSERT INTO role_permission
SELECT org,id,'catalogue.read' FROM role WHERE name IN ('Owner','Administrator','Manager','Sales','Technician','Inventory')
UNION ALL SELECT org,id,'catalogue.write' FROM role WHERE name IN ('Owner','Administrator')
UNION ALL SELECT org,id,'stock.count' FROM role WHERE name IN ('Inventory','Manager')
UNION ALL SELECT org,id,'stock.open' FROM role WHERE name='Owner'
UNION ALL SELECT org,id,'accounts.manage' FROM role WHERE name IN ('Owner','Administrator')
UNION ALL SELECT org,id,'customers.invite' FROM role WHERE name IN ('Owner','Administrator','Sales','Manager','Inventory')
UNION ALL SELECT org,id,'price.edit' FROM role WHERE name IN ('Owner','Administrator');


`);
		await db.query("commit");
	} finally {
		await db.end();
	}
}
seed();
