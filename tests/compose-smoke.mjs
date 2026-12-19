// Run only on the local M2.5 stack. Expects both baseline and candidate inventory images.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const compose = (version, ...args) =>
	execFileSync("docker", ["compose", ...args], {
		env: { ...process.env, VERSION: version },
		encoding: "utf8",
	}).trim();
const id = (name) => compose("m25", "ps", "-q", name);
const unrelated = [
	"identity",
	"catalogue",
	"gateway",
	"worker",
	"web",
	"postgres",
	"redis",
];
const before = unrelated.map(id);
assert(before.every(Boolean));
const base = "http://127.0.0.1:3000";
const headers = {
	connection: "close",
	origin: "http://localhost:3000",
	"x-studio": "1",
	"content-type": "application/json",
};
const email = "sales@north.example";
const credentials = JSON.parse(readFileSync(".env.seed", "utf8"));
const login = await fetch(`${base}/api/auth/login`, {
	method: "POST",
	headers,
	body: JSON.stringify({ email, password: credentials[email].password }),
});
assert.equal(login.status, 201);
const cookie = login.headers.get("set-cookie").split(";")[0];
const check = async (path, status) =>
	assert.equal(
		(await fetch(base + path, { headers: { cookie, connection: "close" } }))
			.status,
		status,
		path,
	);
const run = (version) =>
	compose(
		version,
		"up",
		"-d",
		"--no-build",
		"--no-deps",
		"--wait",
		"inventory",
	);
try {
	await check("/api/v1/inventory", 200);
	compose("m25", "stop", "inventory");
	await check("/api/v1/catalogue", 200);
	await check("/api/v1/inventory", 503);
	await check("/api/me", 200);
	console.log(
		"PASS container inventory stopped, catalogue and staff access live",
	);
	run("drill");
	await check("/api/v1/inventory", 200);
	assert.deepEqual(unrelated.map(id), before);
	console.log("PASS isolated inventory candidate");
} finally {
	run("m25");
	await check("/api/v1/inventory", 200);
	assert.deepEqual(unrelated.map(id), before);
	await fetch(`${base}/api/auth/logout`, {
		method: "POST",
		headers: { ...headers, cookie },
		body: "{}",
	});
	console.log(
		"PASS inventory rollback, all seven unrelated container IDs unchanged",
	);
}
