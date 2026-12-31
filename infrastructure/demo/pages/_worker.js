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
const site = "https://carstudio-360.pages.dev";
const unavailable = () =>
	new Response("CarStudio 360 demo temporarily unavailable.", {
		status: 503,
		headers: { "cache-control": "no-store", "retry-after": "60" },
	});
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.hostname !== "carstudio-360.pages.dev")
			return new Response(null, { status: 404 });
		if (url.protocol !== "https:")
			return Response.redirect(site + url.pathname + url.search, 308);
		if (!["GET", "HEAD", "POST"].includes(request.method))
			return new Response(null, { status: 405 });
		if (request.method === "POST" && request.headers.get("origin") !== site)
			return new Response(null, { status: 403 });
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
					if (![site, target.origin].includes(next.origin))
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
