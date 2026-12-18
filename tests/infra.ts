import { Client } from "pg";
import { Queue, QueueEvents } from "bullmq";
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
async function verify() {
	const sql = new Client({ connectionString: process.env.API_DATABASE_URL });
	await sql.connect();
	try {
		await sql.query("begin");
		const { rows } = await sql.query(
			"select id,org,branch from membership order by org",
		);
		assert.equal(rows.length, 16);
		const context = async (row: (typeof rows)[number]) =>
			sql.query(
				"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
				[row.org, row.branch],
			);
		await context(rows[0]);
		await sql.query(
			"insert into audit(org,branch,member,action) values ($1,$2,$3,'isolation-test')",
			[rows[0].org, rows[0].branch, rows[0].id],
		);
		const visible = async () =>
			(await sql.query("select 1 from audit where action='isolation-test'"))
				.rowCount;
		assert.equal(await visible(), 1);
		await context(rows[8]);
		assert.equal(await visible(), 0);
		await sql.query("rollback");
		assert.equal((await sql.query("select 1 from audit")).rowCount, 0);
	} finally {
		await sql.end();
	}
	const worker = spawn(process.execPath, ["apps/worker/dist/main.js"], {
		stdio: "inherit",
	});
	const connection = { url: process.env.REDIS_URL };
	const queue = new Queue("studio-health", { connection });
	const events = new QueueEvents("studio-health", { connection });
	try {
		await events.waitUntilReady();
		const ping = await queue.add("ping", {}, { removeOnComplete: true });
		assert.equal(await ping.waitUntilFinished(events, 10000), "pong");
	} finally {
		worker.kill();
		await events.close();
		await queue.close();
	}
	console.log("Audit isolation and worker round-trip passed");
}
verify();
