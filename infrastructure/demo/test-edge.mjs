import app from "./pages/_worker.js";
import assert from "node:assert/strict";
const ORIGIN_KEY = "x".repeat(64),
	ORIGIN_URL = "https://backend.invalid";
const env = { ORIGIN_KEY, ORIGIN_URL };
let sent = 0;
globalThis.fetch = async (url, opts) => {
	sent++;
	assert.equal(url.origin, ORIGIN_URL);
	assert.equal(opts.headers.get("x-demo-key"), ORIGIN_KEY);
	assert.equal(opts.headers.get("x-forwarded-host"), null);
	assert.equal(opts.redirect, "manual");
	return new Response("ok", {
		headers: { "set-cookie": "demo=mock; HttpOnly; Secure" },
	});
};
const o = "https://carstudio-360.pages.dev";
for (const [url, origin, status] of [
	[o + "//other.invalid", o, 200],
	[o + "/api/me", o, 200],
	[o + "/api/auth/login", "https://other.invalid", 403],
	["https://preview.invalid", o, 404],
]) {
	const req = new Request(url, {
		method: "POST",
		headers: {
			origin,
			"x-forwarded-host": "other.invalid",
			"x-demo-key": "override",
		},
	});
	const r = await app.fetch(req, env);
	assert.equal(r.status, status);
	if (status === 200) {
		assert.equal(r.headers.get("cache-control"), "private, no-store");
		assert.match(r.headers.get("set-cookie"), /HttpOnly/);
	}
}
assert.equal(sent, 2);
assert.equal((await app.fetch(new Request(o), {})).status, 503);
console.log("Proxy unit checks passed");

const navigation = new Request(o + "/showroom", {
	headers: { accept: "text/html" },
});
let calls = 0;
globalThis.fetch = async () =>
	++calls === 1
		? new Response(null, { status: 502 })
		: new Response("showroom");
assert.equal(await (await app.fetch(navigation, env)).text(), "showroom");
assert.equal(calls, 2);
calls = 0;
globalThis.fetch = async () => {
	calls++;
	return new Response(null, { status: 502 });
};
const warming = await app.fetch(navigation, env);
assert.equal(warming.status, 503);
assert.match(await warming.text(), /Opening the showroom/);
assert.equal(calls, 2);
const post = await app.fetch(
	new Request(o + "/api/v1/auth/login", {
		method: "POST",
		headers: { origin: o, accept: "text/html" },
		body: "{}",
	}),
	env,
);
assert.equal(post.status, 503);
assert.equal(calls, 3);
globalThis.fetch = async () => new Response(null, { status: 200 });
assert.equal(
	(await app.fetch(new Request(o + "/ready"), env)).headers.get(
		"x-showroom-ready",
	),
	"1",
);
globalThis.fetch = async () =>
	new Response("starting", { headers: { "content-type": "text/html" } });
assert.equal((await app.fetch(new Request(o + "/ready"), env)).status, 503);
console.log(
	"Transient 502, repeated 502, single POST and readiness checks passed",
);
