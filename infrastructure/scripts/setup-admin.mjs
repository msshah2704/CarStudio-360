import pg from "pg";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { hash } from "../../packages/db/security.ts";
import { login } from "../../packages/validation/index.ts";
const email = login.shape.email.parse(process.argv[2]);
const connectionString = process.env.DATABASE_URL;
const url = new URL(connectionString);
if (url.hostname !== "127.0.0.1" || url.pathname !== "/studio")
	throw Error("Local studio only");
const db = new pg.Client({ connectionString });
const password = randomBytes(18).toString("base64url");
const encoded = await hash(password);
await db.connect();
try {
	await db.query("begin");
	const { rows } = await db.query(
		"select org,id from showroom where name='North Studio' for update",
	);
	if (rows.length !== 1) throw Error("Expected one seeded North Studio");
	const { org, id: branch } = rows[0];
	if (
		(
			await db.query(
				"select 1 from role where org=$1 and name='Studio Admin'",
				[org],
			)
		).rowCount
	)
		throw Error("Admin already provisioned");
	if ((await db.query("select 1 from staff where email=$1", [email])).rowCount)
		throw Error("Email already registered");
	const id = async (sql, params) =>
		(await db.query(sql + " returning id", params)).rows[0].id;
	const role = await id(
		"insert into role(org,name,privileged) values($1,'Studio Admin',false)",
		[org],
	);
	const copied = await db.query(
		"insert into role_permission(org,role_id,code) select r.org,$2,p.code from role r join role_permission p on p.role_id=r.id where r.org=$1 and r.name='Owner' returning code",
		[org, role],
	);
	if (!copied.rows.some((r) => r.code === "accounts.manage"))
		throw Error("Run migrations and seed first");
	const principal = await id(
		"insert into staff(email,password) values($1,$2)",
		[email, encoded],
	);
	const employee = await id(
		"insert into employee(org,principal,name) values($1,$2,'Studio Admin')",
		[org, principal],
	);
	const member = await id(
		"insert into membership(org,branch,employee_id,role_id) values($1,$2,$3,$4)",
		[org, branch, employee, role],
	);
	await db.query(
		"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
		[org, branch],
	);
	await db.query(
		"insert into audit(org,branch,member,action) values($1,$2,$3,'admin.provision')",
		[org, branch, member],
	);
	mkdirSync(".local", { recursive: true });
	writeFileSync(
		".local/admin-login.txt",
		`MonsterTheCarWorld · http://localhost:3000/admin
Email: ${email}
Password: ${password}

Choose Email and password after signing in, then delete this private file.
`,
		{ flag: "wx", mode: 0o600 },
	);
	await db.query("commit");
	console.log("Local login saved in .local/admin-login.txt");
} finally {
	await db.end();
}
