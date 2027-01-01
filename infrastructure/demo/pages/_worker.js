const temporary = new Set([502, 503, 504, 520, 521, 522, 523, 524, 530]);
const warmup = () => {
	const nonce = crypto.randomUUID();
	return new Response(
		`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Opening the showroom</title>
<style nonce="${nonce}">
body{margin:0;min-height:100svh;display:grid;place-items:center;background:radial-gradient(ellipse at center,#192027,#07090c 68%);font:16px/1.55 system-ui;color:#f7f4ed;text-align:center}
main{padding:24px;max-width:30rem}small{font:13px monospace;color:#efbc77;letter-spacing:.21em}
h1{font-size:clamp(26px,5vw,44px);letter-spacing:-.04em;line-height:1.1}p{color:#ced6df}a{color:#efbc77;display:inline-block;padding:12px}
progress{accent-color:#efbc77;width:160px}
</style><main><small>MONSTER</small><h1>Opening the showroom</h1>
<p role="status">The server is starting. This page will open automatically when it’s ready.</p>
<progress aria-label="Connecting"></progress><br><a href="">Try again</a>
<noscript>Refresh this page in about a minute.</noscript></main>
<script nonce="${nonce}">
let end=Date.now()+120000;
const key='showroom-recovery';
try{
 const previous=Number(sessionStorage.getItem(key));
 if(previous && previous>Date.now()-15000)end=previous;
}catch{}
async function check(){
 if(Date.now()>=end){
 document.querySelector('h1').textContent='Still connecting';
 document.querySelector('p').textContent='The showroom is taking longer than expected. Please try again in a moment.';
 document.querySelector('progress').remove();
 return;
 }
 try{
 const r=await fetch('/ready',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
 if(r.ok && r.headers.get('x-showroom-ready')==='1'){try{sessionStorage.setItem(key,String(end))}catch{}location.reload();return}
 }catch{}
 setTimeout(check,4000)
}
setTimeout(check,3000)
</script></html>`,
		{
			status: 503,
			headers: {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "private, no-store",
				"retry-after": "5",
				"x-robots-tag": "noindex, nofollow",
				"referrer-policy": "no-referrer",
				"content-security-policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
			},
		},
	);
};
const backendSite = "https://carstudio-360.pages.dev";
const sites = new Set([backendSite, "https://monsterthecarworld.pages.dev"]);
const unavailable = () =>
	new Response("MonsterTheCarWorld demo temporarily unavailable.", {
		status: 503,
		headers: { "cache-control": "no-store", "retry-after": "60" },
	});
const guestRoutes = new Map(
	["home", "about", "showroom", "gallery", "reviews", "contact", "demo"].map(
		(key) => [key === "home" ? "/" : "/" + key, key],
	),
);
// Pages can ignore Range. Support a single byte range for the small hero clips.
async function mediaResponse(request, asset) {
	const headers = new Headers(asset.headers);
	headers.set("accept-ranges", "bytes");
	const match = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/i);
	const validator = request.headers.get("if-range");
	if (
		asset.status !== 200 ||
		request.method !== "GET" ||
		!match ||
		(!match[1] && !match[2]) ||
		(validator &&
			validator !== headers.get("etag") &&
			validator !== headers.get("last-modified"))
	)
		return new Response(asset.body, { status: asset.status, headers });
	const bytes = await asset.arrayBuffer();
	const size = bytes.byteLength;
	const start = match[1]
		? Number(match[1])
		: Math.max(0, size - Number(match[2]));
	const end =
		match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
	if (start > end) {
		headers.set("content-range", "bytes */" + size);
		headers.delete("content-length");
		return new Response(null, { status: 416, headers });
	}
	headers.set("content-range", `bytes ${start}-${end}/${size}`);
	headers.set("content-length", String(end - start + 1));
	return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}

async function published(request, url, env) {
	if (
		!env.ASSETS ||
		request.method === "POST" ||
		request.headers.has("x-showroom-origin")
	)
		return;
	const path = url.pathname;
	if (
		/^\/(?:_next\/static\/|generated\/|spins\/|study\/|(?:garage|hero|sheet|upgrades)\.png$|light-study\.webp$)/.test(
			path,
		)
	) {
		const headers = new Headers();
		for (const key of ["range", "if-none-match", "if-range"])
			if (request.headers.has(key)) headers.set(key, request.headers.get(key));
		const asset = await env.ASSETS.fetch(
			new Request(url.origin + path, { method: request.method, headers }),
		);
		if (asset.ok || asset.status === 304 || asset.status === 416) {
			const out = /^\/study\/(?:ignition\.mp[34]|turn\.mp4)$/.test(path)
				? await mediaResponse(request, asset)
				: new Response(asset.body, asset);
			out.headers.set("x-content-type-options", "nosniff");
			out.headers.set("x-showroom-edge", "asset");
			if (path.startsWith("/_next/static/"))
				out.headers.set("cache-control", "public,max-age=31536000,immutable");
			return out;
		}
		return;
	}
	// Session-specific HTML and every authenticated API request stay on the gateway.
	if (
		request.headers.has("authorization") ||
		/(?:^|;\s*)(?:__Host-studio|studio)=/.test(
			request.headers.get("cookie") || "",
		)
	)
		return;
	if (path === "/api/v1/me" && request.method === "GET")
		return Response.json(
			{ message: "Unauthenticated" },
			{ status: 401, headers: { "cache-control": "private, no-store" } },
		);
	const key = guestRoutes.get(path);
	if (!key) return;
	const template = await env.ASSETS.fetch(
		new Request(url.origin + "/_guest/" + key + ".json"),
	);
	if (!template.ok) return;
	const { html, nonce, policy } = await template.json();
	// Fresh, matching CSP and script nonces for every response. Never cache finished documents.
	const fresh = btoa(crypto.randomUUID());
	return new Response(
		request.method === "HEAD" ? null : html.replaceAll(nonce, fresh),
		{
			headers: {
				"content-type": "text/html; charset=utf-8",
				"content-security-policy": policy.replaceAll(nonce, fresh),
				"cache-control": "private, no-store",
				"x-showroom-edge": "guest",
				"x-frame-options": "DENY",
				"x-content-type-options": "nosniff",
				"x-robots-tag": "noindex, nofollow, noarchive",
				"strict-transport-security": "max-age=86400",
				"referrer-policy": "no-referrer",
				"permissions-policy": "camera=(), microphone=(), geolocation=()",
			},
		},
	);
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const site = "https://" + url.host;
		if (!sites.has(site)) return new Response(null, { status: 404 });
		if (url.protocol !== "https:")
			return Response.redirect(site + url.pathname + url.search, 308);
		if (!["GET", "HEAD", "POST"].includes(request.method))
			return new Response(null, { status: 405 });
		if (request.method === "POST" && request.headers.get("origin") !== site)
			return new Response(null, { status: 403 });
		if (url.pathname.startsWith("/_guest/"))
			return new Response(null, { status: 404 });
		const local = await published(request, url, env).catch(() => undefined);
		if (local) return local;
		if (!env.ORIGIN_URL || !env.ORIGIN_KEY || env.ORIGIN_KEY.length !== 64)
			return unavailable();
		const target = new URL(env.ORIGIN_URL);
		if (target.protocol !== "https:") return unavailable();
		target.pathname = url.pathname;
		target.search = url.search;
		const headers = new Headers();
		for (const name of [
			"accept",
			"accept-language",
			"content-type",
			"cookie",
			"origin",
			"x-studio",
			"rsc",
			"next-router-state-tree",
			"next-url",
			"next-router-prefetch",
			"next-router-segment-prefetch",
			"range",
			"if-none-match",
			"if-modified-since",
		]) {
			if (request.headers.has(name))
				headers.set(name, request.headers.get(name));
		}
		// Only translate the exact browser origin validated above for this host.
		// Render still accepts a single fixed origin on its private gateway.
		if (headers.get("origin") === site) headers.set("origin", backendSite);
		headers.set("x-demo-key", env.ORIGIN_KEY);
		headers.set(
			"x-demo-ip",
			request.headers.get("cf-connecting-ip") || "127.0.0.1",
		);
		const page =
			request.method === "GET" &&
			!url.pathname.startsWith("/api/") &&
			!url.pathname.startsWith("/_next/") &&
			request.headers.get("accept")?.includes("text/html") &&
			!request.headers.has("rsc");
		const ready = url.pathname === "/ready" && request.method === "GET";
		if (ready) headers.delete("cookie");
		// Only retry safe document reads. Never repeat a sign-in or mutation.
		for (let attempt = 0; attempt <= (page ? 1 : 0); attempt++) {
			try {
				const response = await fetch(target, {
					method: request.method,
					body: request.body,
					headers,
					redirect: "manual",
					cache: "no-store",
					...(page || ready ? { signal: AbortSignal.timeout(5500) } : {}),
				});
				if (ready) {
					const ok =
						response.status === 200 &&
						!response.headers.get("content-type")?.includes("text/html");
					await response.body?.cancel();
					return new Response(null, {
						status: ok ? 200 : 503,
						headers: {
							"cache-control": "no-store",
							"x-showroom-ready": ok ? "1" : "0",
						},
					});
				}
				if (temporary.has(response.status)) {
					await response.body?.cancel();
					if (!page) return unavailable();
					if (attempt) return warmup();
					await new Promise((resolve) => setTimeout(resolve, 700));
					continue;
				}
				const out = new Response(response.body, response);
				const location = out.headers.get("location");
				if (location) {
					const next = new URL(location, target);
					if (![site, backendSite, target.origin].includes(next.origin))
						return unavailable();
					out.headers.set(
						"location",
						site + next.pathname + next.search + next.hash,
					);
				}
				out.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
				out.headers.set("strict-transport-security", "max-age=86400");
				if (
					!url.pathname.startsWith("/_next/static/") ||
					out.headers.has("set-cookie")
				)
					out.headers.set("cache-control", "private, no-store");
				return out;
			} catch {
				if (!page) return unavailable();
				if (attempt) return warmup();
			}
		}
		return unavailable();
	},
};
