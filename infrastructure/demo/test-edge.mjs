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
const alias = "https://monsterthecarworld.pages.dev";
for (const site of [o, alias]) {
	let count = 0;
	globalThis.fetch = async (url, opts) => {
		count++;
		assert.equal(url.origin, ORIGIN_URL);
		assert.equal(opts.headers.get("origin"), o);
		return new Response(null, {
			status: 303,
			headers: { location: o + "/staff?next=1" },
		});
	};
	for (const origin of [
		site === o ? alias : o,
		"null",
		"https://other.invalid",
		undefined,
	]) {
		const denied = await app.fetch(
			new Request(site + "/api/v1/auth/login", {
				method: "POST",
				headers: origin ? { origin } : {},
			}),
			env,
		);
		assert.equal(denied.status, 403);
	}
	assert.equal(count, 0);
	const redirect = await app.fetch(
		new Request(site + "/api/v1/auth/login", {
			method: "POST",
			headers: { origin: site },
		}),
		env,
	);
	assert.equal(redirect.status, 303);
	assert.equal(redirect.headers.get("location"), site + "/staff?next=1");
	assert.equal(count, 1);
}
console.log("Both production hosts passed origin, redirect and proxy checks");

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

let forwarded = 0;
globalThis.fetch = async () => {
	forwarded++;
	return new Response("dynamic");
};
env.ASSETS = {
	async fetch(request) {
		const path = new URL(request.url).pathname;
		assert(!request.headers.has("cookie"));
		if (path === "/study/turn.mp4") {
			assert.equal(request.headers.get("range"), "bytes=0-9");
			return new Response("0123456789", { status: 206 });
		}
		if (path.startsWith("/_guest/"))
			return Response.json({
				html: '<script nonce="original"></script>',
				nonce: "original",
				policy: "script-src 'nonce-original'",
			});
		return new Response(null, { status: 404 });
	},
};
const guest = (path, headers = {}) =>
	app.fetch(new Request(o + path, { headers }), env);
const seen = new Set();
for (const path of [
	"/",
	"/",
	"/contact",
	"/gallery",
	"/about",
	"/reviews",
	"/demo",
	"/showroom",
]) {
	const response = await guest(path);
	const nonce = response.headers
		.get("content-security-policy")
		.match(/'nonce-([^']+)'/)[1];
	assert(!seen.has(nonce) && nonce !== "original");
	seen.add(nonce);
	assert.equal(
		await response.text(),
		'<script nonce="' + nonce + '"></script>',
	);
	assert.equal(response.headers.get("cache-control"), "private, no-store");
}
assert.equal((await guest("/_guest/home.json")).status, 404);
assert.equal(
	(await guest("/study/turn.mp4", { range: "bytes=0-9" })).status,
	206,
);
assert.equal((await guest("/api/v1/me")).status, 401);
assert.equal(forwarded, 0);
for (const path of [
	"/admin",
	"/staff",
	"/customer",
	"/api/v1/accounts",
	"/api/v1/auth/owner",
	"/_next/static/unknown.js",
]) {
	assert.equal(await (await guest(path)).text(), "dynamic");
}
for (const path of ["/", "/showroom", "/api/v1/me"]) {
	assert.equal(
		await (
			await guest(path, { cookie: "other=1; __Host-studio=example" })
		).text(),
		"dynamic",
	);
}
console.log(
	"Guest isolation, private routes, fresh CSP, media ranges and fallback passed",
);
env.ASSETS.fetch = async () =>
	new Response("0123456789", { headers: { "content-length": "10" } });
for (const [range, status, expected] of [
	["bytes=0-1", 206, "01"],
	["bytes=6-", 206, "6789"],
	["bytes=-3", 206, "789"],
	["bytes=10-12", 416, ""],
]) {
	const r = await guest("/study/turn.mp4", { range });
	assert.equal(r.status, status);
	assert.equal(await r.text(), expected);
}
console.log("Media seeking passed when upstream ignores Range");
