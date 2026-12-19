import { Client } from "pg";
import { Queue, QueueEvents } from "bullmq";
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { write, list } from "../apps/api/catalogue";
async function verify() {
	// biome-ignore lint/suspicious/noUndeclaredEnvVars: standalone integration runner outside Turbo
	const sql = new Client({ connectionString: process.env.API_DATABASE_URL });
	await sql.connect();
	try {
		await sql.query("begin");
		const { rows } = await sql.query(
			"select id,org,branch from membership order by org",
		);
		assert.ok(rows.length >= 16);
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
		const u = {
			...rows[0],
			permissions: ["catalogue.write", "stock.open", "stock.count"],
		};
		const save = async (kind: string, data: Record<string, string>) =>
			(await write(sql, u, { action: "save", kind, data })).id;
		const parent = await save("category", { code: "TEST-M2", name: "Test" });
		const vehicle = await save("vehicle", {
			name: "Car",
			code: "M2-CAR",
			make: "Example",
			model: "One",
			generation: "A",
			year: "2025",
			variant: "X",
			colour: "White",
		});
		const id = await save("sku", {
			code: "M2-TEST",
			name: "Test item",
			parent,
			brand: "Sample",
			product: "Mat",
			variant: "Black",
			unit: "piece",
			price: "100.01",
			installation: "0",
			minimum: "1",
		});
		const service = await save("service", {
			code: "M2-SVC",
			name: "Wash",
			parent,
			price: "900",
			scope: "Body",
		});
		await save("rate", { parent: service, vehicle, price: "501.05" });
		const pack = await save("package", {
			parent,
			code: "M2-PACK",
			name: "Kit",
			price: "600",
			components: "M2-TEST,M2-SVC",
		});
		const getResults = async () => (await list(sql, u, vehicle)).fit;
		assert.equal((await getResults())[id].status, "Review");
		assert.equal((await getResults())[service].price, "501.05");
		for (const item of [service, id])
			await save("fit", {
				parent: item,
				decision: "Allow",
				evidence: "Synthetic",
			});
		assert.equal((await getResults())[pack].status, "Compatible");
		await save("fit", {
			parent: id,
			decision: "Deny",
			make: "Example",
			evidence: "Exception",
		});
		assert.equal((await getResults())[pack].status, "Excluded");
		const opening = { action: "open", id, version: 1, quantity: "4" };
		await assert.rejects(
			write(sql, u, { ...opening, quantity: "0.5" }),
			/unit/,
		);
		await write(sql, u, opening);
		const pending = (await list(sql, u)).rows.find((r) => r.id === id);
		assert.equal(pending?.quantity, null);
		const review = {
			action: "review",
			request: pending?.pending,
			id,
			version: 1,
			approve: true,
		};
		await assert.rejects(write(sql, u, review), /Another employee/);
		const reviewer = { ...u, id: rows[1].id };
		await write(sql, reviewer, { ...review, approve: false });
		await write(sql, u, opening);
		const second = {
			...review,
			request: (await list(sql, u)).rows.find((r) => r.id === id)?.pending,
		};
		await write(sql, reviewer, second);
		await assert.rejects(write(sql, reviewer, second), /reviewed/);
		await sql.query("savepoint duplicate");
		await assert.rejects(write(sql, u, opening), /Duplicate/);
		await sql.query("rollback to duplicate");
		assert.equal(
			(await list(sql, u)).rows.find((r) => r.id === id)?.quantity,
			"4.000",
		);
		await assert.rejects(
			write(sql, u, { action: "archive", id: parent, version: 1 }),
			/dependent/,
		);
		await assert.rejects(
			write(sql, u, { action: "archive", id: pack, version: 2 }),
			/Refresh/,
		);
		await write(sql, u, { action: "archive", id: pack, version: 1 });
		assert.equal(
			(
				await sql.query("select 1 from catalogue_revision where item=$1", [
					pack,
				])
			).rowCount,
			2,
		);
		const otherOrg = rows.find((row) => row.org !== rows[0].org);
		assert.ok(otherOrg);
		await context(otherOrg);
		for (const table of ["catalogue", "catalogue_revision", "opening"]) {
			const column =
				table === "catalogue" ? "id" : table === "opening" ? "sku" : "item";
			assert.equal(
				(await sql.query(`select 1 from ${table} where ${column}=$1`, [id]))
					.rowCount,
				0,
			);
		}
		console.log(
			"Catalogue, fit, rates, opening counts, archive and isolation passed",
		);
		assert.equal(await visible(), 0);
		await sql.query("rollback");
		assert.equal((await sql.query("select 1 from audit")).rowCount, 0);
	} finally {
		await sql.end();
	}
	const worker = spawn(
		process.execPath,
		["apps/worker/dist/apps/worker/main.js"],
		{
			stdio: "inherit",
		},
	);
	// biome-ignore lint/suspicious/noUndeclaredEnvVars: standalone integration runner outside Turbo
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
