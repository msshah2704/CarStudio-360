import { createAuthQueue } from "./auth-queue.mjs";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { createECDH, hkdfSync, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

const k = JSON.parse(readFileSync("/etc/secrets/demo.json", "utf8"));
if (!/^[a-f0-9]{64}$/.test(k.edge)) throw Error("Invalid edge configuration");
const host = "carstudio-360.pages.dev";
const WEB_ORIGIN = "https://" + host;
// Stable per showroom across free service restarts. Rotate with the identity secret.
const vapid = createECDH("prime256v1");
vapid.setPrivateKey(
	Buffer.from(
		hkdfSync(
			"sha256",
			Buffer.from(k.i, "hex"),
			k.branch,
			"MonsterTheCarWorld/web-push/v1",
			32,
		),
	),
);
const PUSH_PUBLIC = vapid.getPublicKey().toString("base64url");
const SHOWROOM_FEATURES =
	"referrals,commissions,tasks,notifications,quotes,sharing,email,sms,whatsapp,free-alerts,push";
const base = "http://127.0.0.1:";
const services = {
	identity: {
		SERVICE_KEY: k.i,
		MFA_KEY: k.mfa,
		PUBLIC_SHOWROOM_ID: k.branch,
		PUSH_PUBLIC,
		WEB_ORIGIN,
		SHOWROOM_FEATURES,
	},
	catalogue: { SERVICE_KEY: k.c },
	inventory: { SERVICE_KEY: k.v },
	worker: {
		REDIS_URL: k.redis,
		SHOWROOM_FEATURES,
		ALERT_BRANCH: k.branch,
		ALERT_POLICY: "free-only",
		PUSH_PUBLIC,
		PUSH_PRIVATE: vapid.getPrivateKey().toString("base64url"),
	},
	gateway: {
		WEB_ORIGIN,
		IDENTITY_KEY: k.i,
		CATALOGUE_KEY: k.c,
		INVENTORY_KEY: k.v,
		IDENTITY_URL: base + 3101,
		CATALOGUE_URL: base + 3102,
		INVENTORY_URL: base + 3103,
	},
	web: { WEB_ORIGIN, GATEWAY_URL: base + 3100 },
};
const children = new Set();
let closing = false;
function launch(name, check = true, delay = 2000) {
	if (closing) return;
	const env = {
		PATH: process.env.PATH,
		NODE_ENV: "production",
		BIND: "127.0.0.1",
		DEMO_HOST: "render",
		NEXT_TELEMETRY_DISABLED: "1",
		SERVICE: name,
		...services[name],
		SERVICE_DB: k.db[name],
	};
	const args = check
		? ["infrastructure/production/preflight.mjs"]
		: name === "web"
			? [
					"../../node_modules/next/dist/bin/next",
					"start",
					"-H",
					"127.0.0.1",
					"-p",
					"3000",
				]
			: ["dist/apps/" + name + "/main.js"];
	const child = spawn(process.execPath, args, {
		cwd: check ? "." : "apps/" + name,
		env,
		stdio: "inherit",
	});
	children.add(child);
	child.once("close", (code) => {
		children.delete(child);
		if (closing) return;
		if (check && code === 0) return launch(name, false, delay);
		console.error(name, "stopped", code);
		setTimeout(
			() => launch(name, true, Math.min(30000, delay * 2)),
			delay,
		).unref();
	});
}
const admit = createAuthQueue();
const server = createServer(async (req, res) => {
	function fail(status) {
		res.writeHead(status, { "cache-control": "no-store" });
		res.end();
	}
	if (req.url === "/ready") {
		try {
			await Promise.all(
				[3000, 3100, 3101, 3102, 3103, 3104].map(async (port) => {
					const r = await fetch(
						base + port + (port === 3000 ? "/" : "/health/ready"),
						{
							method: port === 3000 ? "HEAD" : "GET",
							signal: AbortSignal.timeout(3000),
						},
					);
					await r.body?.cancel();
					if (!r.ok) throw Error();
				}),
			);
			return fail(200);
		} catch {
			return fail(503);
		}
	}
	const token = req.headers["x-demo-key"] ?? "";
	const ip = req.headers["x-demo-ip"];
	if (
		!/^[a-f0-9]{64}$/.test(token) ||
		!timingSafeEqual(Buffer.from(token), Buffer.from(k.edge)) ||
		!isIP(ip ?? "") ||
		!/^\/(?!\/)/.test(req.url) ||
		!["GET", "HEAD", "POST"].includes(req.method)
	)
		return fail(404);
	if (req.method === "POST" && req.headers.origin !== WEB_ORIGIN)
		return fail(403);
	if (!(await admit(req, res))) {
		if (!res.destroyed) return fail(429);
		return;
	}
	if (res.destroyed) return;
	const headers = {
		host,
		"x-forwarded-host": host,
		"x-forwarded-proto": "https",
		"x-forwarded-for": ip,
	};
	for (const [name, value] of Object.entries(req.headers)) {
		if (
			!/^(x-demo-|x-forwarded-|cf-|forwarded$|host$|connection$|transfer-encoding$|upgrade$|x-real-ip$)/.test(
				name,
			)
		)
			headers[name] = value;
	}
	const upstream = request(
		{
			hostname: "127.0.0.1",
			port: 3000,
			path: req.url,
			method: req.method,
			headers,
		},
		(r) => {
			res.writeHead(r.statusCode, r.headers);
			r.pipe(res);
		},
	);
	upstream.on("error", () => (res.headersSent ? res.destroy() : fail(502)));
	upstream.setTimeout(30000, () => upstream.destroy());
	res.on("close", () => upstream.destroy());
	req.pipe(upstream);
});
server.listen(Number(process.env.PORT), "0.0.0.0");
for (const name of Object.keys(services)) launch(name);
for (const signal of ["SIGTERM", "SIGINT"])
	process.once(signal, () => {
		closing = true;
		server.close();
		for (const child of children) child.kill("SIGTERM");
		setTimeout(() => process.exit(1), 10000).unref();
	});
