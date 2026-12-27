// Only run on a separate local schema-only restore named cleancheck.
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { Secret, TOTP } from "otpauth";
import { bootstrap } from "../infrastructure/production/bootstrap.mjs";
import { factor, matches } from "../packages/db/security.ts";
import { publicScope } from "../apps/identity/operations.ts";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
const env = process.env;
const url = new URL(env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.port, env.GITHUB_ACTIONS === "true" ? "55432" : "55439");
assert.match(env.CHECK_DB, /^cleancheck_[0-9]+$/);
url.pathname = "/" + env.CHECK_DB;
process.env.MFA_KEY = randomBytes(32).toString("hex");
const db = new Client({ connectionString: url.href });
const user = (name) => {
	const secret = new Secret({ size: 20 }).base32;
	return {
		name,
		email: name + "@example.invalid",
		password: randomBytes(24).toString("hex"),
		secret,
		otp: new TOTP({ secret }).generate(),
	};
};
await db.connect();
try {
	const data = {
		organization: "QA",
		showroom: "Test",
		owner: user("owner"),
		recovery: user("recovery"),
	};
	await assert.rejects(bootstrap(db, { ...data, recovery: data.owner }));
	const branch = await bootstrap(db, data);
	await assert.rejects(bootstrap(db, data), /already provisioned/);
	process.env.WEB_ORIGIN = "https://studio.example";
	delete env.PUBLIC_SHOWROOM_ID;
	assert.equal(await publicScope(db), false);
	process.env.PUBLIC_SHOWROOM_ID = branch;
	await db.query("begin");
	assert.equal(await publicScope(db), true);
	assert.equal(
		(await db.query("select current_setting('studio.branch') as b")).rows[0].b,
		branch,
	);
	const staff = await db.query("select email,password,factor from staff");
	assert.equal(staff.rowCount, 2);
	for (const u of [data.owner, data.recovery]) {
		const row = staff.rows.find((r) => r.email === u.email);
		assert(await matches(u.password, row.password));
		assert(factor(row.factor).validate({ token: u.otp, window: 1 }) !== null);
	}
	assert.equal(
		(await db.query("select 1 from audit where action='security.bootstrap'"))
			.rowCount,
		2,
	);
	assert.equal(
		(await db.query("select 1 from identity_service.local_owner_setup"))
			.rowCount,
		0,
	);
	await db.query("rollback");
	const config = parseEnv(readFileSync(".env.identity", "utf8"));
	const service = new URL(config.SERVICE_DB);
	assert.equal(service.hostname, url.hostname);
	assert.equal(service.port, url.port);
	service.pathname = url.pathname;
	const child = spawn(
		process.execPath,
		["apps/identity/dist/apps/identity/main.js"],
		{
			stdio: "ignore",
			env: {
				...config,
				PORT: "3381",
				SERVICE_DB: service.href,
				WEB_ORIGIN: env.WEB_ORIGIN,
				PUBLIC_SHOWROOM_ID: branch,
				MFA_KEY: env.MFA_KEY,
			},
		},
	);
	try {
		const base = "http://127.0.0.1:3381";
		for (let i = 0; i < 50; i++) {
			await wait(150);
			assert.equal(child.exitCode, null);
			if (
				await fetch(base + "/health/ready")
					.then((r) => r.ok)
					.catch(() => false)
			)
				break;
		}
		const headers = {
			authorization: "Bearer " + config.SERVICE_KEY,
			origin: env.WEB_ORIGIN,
			"x-studio": "1",
			"content-type": "application/json",
		};
		const signIn = (u, otp) =>
			fetch(base + "/api/auth/login", {
				method: "POST",
				headers,
				body: JSON.stringify({ email: u.email, password: u.password, otp }),
			});
		for (const u of [data.owner, data.recovery]) {
			assert.equal((await signIn(u)).status, 401);
			const otp = new TOTP({ secret: u.secret }).generate({
				timestamp: Date.now() + 30000,
			});
			const response = await signIn(u, otp);
			assert.equal(response.status, 201);
			const cookie = response.headers.get("set-cookie").split(";")[0];
			assert(cookie.startsWith("__Host-studio="));
			const me = await fetch(base + "/api/me", {
				headers: { ...headers, cookie },
			});
			assert.equal(me.status, 200);
			assert((await me.json()).permissions.includes("accounts.manage"));
			assert.equal((await signIn(u, otp)).status, 401);
		}
		console.log(
			"PASS both restricted-role logins, MFA requirement, cookie and replay denial",
		);
	} finally {
		child.kill();
	}

	console.log(
		"PASS clean bootstrap, independent factors, audited provisioning and explicit public scope",
	);
} finally {
	await db.end();
}
