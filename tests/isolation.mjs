import { checkPortals } from "./portals.mjs";
// Run against an isolated restore in the project's local Docker cluster.
import { strict as assert } from "node:assert";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { TOTP } from "otpauth";
import { Queue } from "bullmq";
import pg from "pg";
const name = `m25_test_${Date.now()}`;
const read = (file) => parseEnv(readFileSync(file, "utf8"));
const target = (value) => {
	const url = new URL(value);
	assert.equal(url.hostname, "127.0.0.1");
	url.pathname = `/${name}`;
	return url.href;
};
const dir = `${process.cwd()}/.local/${name}`;
mkdirSync(dir, { recursive: true });
execFileSync("docker", [
	"compose",
	"exec",
	"-T",
	"postgres",
	"sh",
	"-ec",
	`createdb -U studio ${name} && pg_dump -Fc -U studio studio | pg_restore -U studio -e -d ${name}`,
]);
const db = new pg.Client({
	connectionString: target(read(".env").DATABASE_URL),
});
await db.connect();
const login = JSON.parse(readFileSync(".env.seed", "utf8"));
const children = new Map();
const urls = {
	gateway: 3210,
	identity: 3211,
	catalogue: 3212,
	inventory: 3213,
	worker: 3214,
};
const url = (key) => `http://127.0.0.1:${urls[key]}`;
const redis = `${read(".env.worker").REDIS_URL}/13`;
const queue = new Queue("studio-delivery", { connection: { url: redis } });
async function until(check) {
	for (let n = 0; n < 100; n++) {
		if (await check()) return;
		await pause(150);
	}
	throw Error("Readiness or recovery deadline exceeded");
}
async function start(service, noRedis = false) {
	const file = read(`.env.${service}`);
	const env = {
		...file,
		PORT: String(urls[service]),
		POLICY_DIR: dir,
		IDENTITY_URL: url("identity"),
		CATALOGUE_URL: url("catalogue"),
		INVENTORY_URL: url("inventory"),
		REDIS_URL: noRedis ? "redis://127.0.0.1:1/13" : redis,
	};
	if (file.SERVICE_DB) env.SERVICE_DB = target(file.SERVICE_DB);
	const proc = spawn(
		process.execPath,
		[`apps/${service}/dist/apps/${service}/main.js`],
		{ env, stdio: ["ignore", "ignore", "inherit"] },
	);
	children.set(service, proc);
	await until(async () => {
		if (proc.exitCode !== null) throw Error(`${service} failed`);
		return fetch(`${url(service)}/health/${noRedis ? "live" : "ready"}`)
			.then((r) => r.ok)
			.catch(() => false);
	});
}
async function stop(service) {
	const child = children.get(service);
	if (!child) return;
	children.delete(service);
	if (child.exitCode === null && child.signalCode === null) {
		const end = once(child, "exit");
		child.kill("SIGCONT");
		child.kill("SIGTERM");
		await end;
	}
}
async function call(path, cookie = "", data) {
	return fetch(`${url("gateway")}/api/${path}`, {
		method: data ? "POST" : "GET",
		headers: {
			origin: "http://localhost:3000",
			"x-studio": "1",
			"content-type": "application/json",
			cookie,
		},
		body: JSON.stringify(data),
	});
}
async function session(role) {
	const email = `${role}@north.example`;
	const { password, secret } = login[email];
	const response = await call("auth/login", "", {
		email,
		password,
		otp: secret ? new TOTP({ secret }).generate() : undefined,
	});
	assert.equal(response.status, 201);
	return response.headers.get("set-cookie").split(";")[0];
}
try {
	// Local operators can archive sample accounts. Only restore test fixtures in the isolated copy.
	assert.equal(
		(await db.query("select current_database() as db")).rows[0].db,
		name,
	);
	await db.query(
		"update membership set active=true where employee_id in (select e.id from employee e join staff s on e.principal=s.id where s.email=any($1))",
		[["sales@north.example", "manager@north.example"]],
	);
	await db.query("update staff set last_step=null");
	await Promise.all(
		["gateway", "catalogue", "identity", "inventory"].map(start),
	);
	const manager = await session("manager"),
		owner = await session("owner"),
		sales = await session("sales");
	assert.equal(
		(
			await fetch(`${url("catalogue")}/api/catalogue`, {
				headers: { cookie: manager },
			})
		).status,
		403,
	);
	const create = async (kind, data) => {
		const r = await call("v1/catalogue", owner, {
			action: "save",
			kind,
			data,
		});
		assert.equal(r.status, 201);
		return (await r.json()).id;
	};
	await checkPortals(call, owner, create);
	const original = "owner@north.example";
	const { password: current, secret } = login[original];
	const email = `${crypto.randomUUID()}@example.org`;
	const password = crypto.randomUUID();
	const change = (cookie, body) => call("accounts/password", cookie, body);
	assert.equal(
		(
			await change(sales, {
				email,
				current: login["sales@north.example"].password,
			})
		).status,
		403,
	);
	assert.equal(
		(await change(owner, { email, current: crypto.randomUUID() })).status,
		401,
	);
	assert.equal(
		(await change(owner, { email: "sales@north.example", current })).status,
		409,
	);
	assert.equal((await change(owner, { email, current })).status, 201);
	assert.equal((await (await call("me", owner)).json()).email, email);
	assert.equal((await change(owner, { email, password, current })).status, 201);
	const otp = new TOTP({ secret }).generate({ timestamp: Date.now() + 30000 });
	assert.equal(
		(await call("auth/login", "", { email: original, password: current, otp }))
			.status,
		401,
	);
	assert.equal(
		(await call("auth/login", "", { email, password, otp })).status,
		201,
	);
	console.log(
		"PASS owner email change, duplicate rejection, staff restriction and sign-in with new credentials",
	);
	const parent = await create("category", { code: name, name: "Demo" });
	const id = await create("sku", {
		parent,
		name: "Mat",
		code: `${name}sku`,
		product: "Mat",
		unit: "piece",
		variant: "S",
		brand: "Example",
		minimum: "2",
		installation: "0",
		price: "10",
	});
	const open = { action: "open", id, quantity: "7", version: 1 };
	const statuses = await Promise.all(
		["catalogue", "v1/inventory"].map(
			async (route) => (await call(route, manager, open)).status,
		),
	);
	assert.deepEqual(statuses.sort(), [201, 409]);
	const request = (await (await call("v1/inventory", owner)).json())[id]
		.pending;
	const review = { action: "review", approve: true, request, id, version: 1 };
	assert.equal((await call("v1/inventory", owner, review)).status, 201);
	assert.equal((await call("catalogue", owner, review)).status, 409);
	const legacy = await (await call("catalogue", sales)).json();
	assert.equal(legacy.rows.find((r) => r.id === id).quantity, "7.000");
	assert.equal(
		(await call("v1/catalogue", owner, { action: "archive", id, version: 1 }))
			.status,
		409,
	);
	console.log(
		"PASS legacy composition, concurrent duplicate command, stock approval, archive guard",
	);
	const policy = (mode) =>
		writeFileSync(
			`${dir}/inventory.json`,
			JSON.stringify({
				version: Date.now(),
				mode,
				message: "Scheduled",
				startsAt: new Date().toISOString(),
			}),
		);
	policy("readonly");
	assert.equal((await call("v1/inventory", sales)).status, 200);
	assert.equal((await call("v1/inventory", owner, review)).status, 503);
	policy("offline");
	assert.equal(
		(await (await call("v1/inventory", owner)).json()).code,
		"MAINTENANCE",
	);
	policy("off");
	await stop("inventory");
	assert.equal((await call("v1/catalogue", sales)).status, 200);
	assert.equal(
		(await call("v1/catalogue", sales, { action: "archive", id, version: 1 }))
			.status,
		403,
	);
	assert.equal((await call("catalogue", sales)).status, 503);
	await start("inventory");
	assert.equal((await call("v1/inventory", sales)).status, 200);
	children.get("inventory").kill("SIGSTOP");
	const before = Date.now();
	const slow = call("v1/inventory", sales);
	assert.equal((await call("team", manager)).status, 200);
	assert.ok(Date.now() - before < 1500);
	assert.equal((await slow).status, 503);
	assert.ok(Date.now() - before < 5400);
	children.get("inventory").kill("SIGCONT");
	await stop("catalogue");
	assert.equal((await call("v1/inventory", manager)).status, 200);
	assert.equal((await call("me", manager)).status, 200);
	await start("catalogue");
	await stop("identity");
	assert.equal((await call("v1/catalogue", manager)).status, 503);
	assert.equal((await call("auth/login", "", {})).status, 503);
	await start("identity");
	assert.equal((await call("v1/catalogue", manager)).status, 200);
	console.log(
		"PASS maintenance, stop, latency isolation, authorization, recovery",
	);
	const events = (
		await db.query(
			"select id from delivery.outbox where aggregate_id=$1 and done is null",
			[id],
		)
	).rows;
	assert.equal(events.length, 3);
	await start("worker", true);
	await pause(1800);
	assert.equal((await fetch(`${url("worker")}/health/ready`)).status, 503);
	assert.equal((await call("v1/catalogue", manager)).status, 200);
	assert.equal(
		(
			await db.query(
				"select id from delivery.outbox where aggregate_id=$1 and done is null",
				[id],
			)
		).rowCount,
		3,
	);
	await stop("worker");
	console.log("PASS worker disconnected from Redis, backlog retained");
	await start("worker");
	await until(
		async () =>
			(
				await db.query(
					"select 1 from delivery.outbox where aggregate_id=$1 and done is null",
					[id],
				)
			).rowCount === 0,
	);
	const duplicate = await queue.add(
		"receipt",
		{ id: events[0].id },
		{ removeOnComplete: false },
	);
	await until(async () => (await duplicate.getState()) === "completed");
	assert.equal(
		(
			await db.query("select 1 from delivery.receipt where id=$1", [
				events[0].id,
			])
		).rowCount,
		1,
	);
	const failed = await queue.add("receipt", { id: crypto.randomUUID() });
	await until(async () => (await failed.getState()) === "failed");
	for (const [service, sql] of [
		["catalogue", "update count_request set approved=false where false"],
		["inventory", "update catalogue set archived=true where false"],
		["identity", "select * from opening"],
	]) {
		const client = new pg.Client({
			connectionString: target(read(`.env.${service}`).SERVICE_DB),
		});
		await client.connect();
		try {
			await assert.rejects(client.query(sql), { code: "42501" });
		} finally {
			await client.end();
		}
	}
	console.log(
		"PASS durable backlog, duplicate event, failed job and denied cross-service SQL",
		name,
	);
} finally {
	await Promise.all([...children.keys()].map(stop));
	await queue.close();
	await db.end();
}
