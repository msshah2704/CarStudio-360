import pg from "pg";
import { readFileSync } from "node:fs";
import { matches, digest } from "../../packages/db/security.ts";
const connectionString = process.env.DATABASE_URL;
const url = new URL(connectionString);
if (url.hostname !== "127.0.0.1" || url.pathname !== "/studio")
	throw Error("Local studio only");
const password = readFileSync(".local/admin-login.txt", "utf8").match(
	/^Password: (\S+)$/m,
)?.[1];
const db = new pg.Client({ connectionString });
await db.connect();
try {
	const { rows } = await db.query(
		"select s.password,m.id from membership m join role r on r.id=m.role_id join employee e on e.id=m.employee_id join staff s on s.id=e.principal where r.name='Studio Admin' and s.email='admin@carstudio.local' and s.factor is null and m.active and s.active",
	);
	if (
		rows.length !== 1 ||
		!password ||
		!(await matches(password, rows[0].password))
	)
		throw Error("Temporary account already changed");
	const result = await db.query(
		"insert into identity_service.local_owner_setup(member,initial_digest) values($1,$2) on conflict do nothing",
		[rows[0].id, digest(rows[0].password)],
	);
	console.log(
		result.rowCount ? "Local owner registration ready" : "Already provisioned",
	);
} finally {
	await db.end();
}
