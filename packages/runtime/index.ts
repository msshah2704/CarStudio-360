import { trace } from "./trace";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ForbiddenException, type INestApplication } from "@nestjs/common";
import { Pool, type PoolClient } from "pg";
import pino from "pino";
import { z } from "zod";
import { ports, principal, type Principal } from "../contracts";
export type Request = IncomingMessage & { body?: unknown };
export const log = pino({
	base: {
		service: process.env.SERVICE ?? process.cwd().split("/").pop(),
		version: process.env.VERSION ?? "dev",
	},
});
export function database(max = 5) {
	if (!process.env.SERVICE_DB) throw Error("Missing service database");
	const db = new Pool({
		connectionString: process.env.SERVICE_DB,
		max,
		connectionTimeoutMillis: process.env.DEMO_HOST === "render" ? 4000 : 600,
		statement_timeout: 1800,
		lock_timeout: 600,
		idle_in_transaction_session_timeout: 4000,
	});
	db.on("error", () => log.error("Pool connection failed"));
	return db;
}
export async function scoped<T>(
	db: Pool,
	req: Request,
	fn: (c: PoolClient, u: Principal) => Promise<T>,
	productsOnly = false,
) {
	const expiry = Number(req.headers["x-context-expiry"]);
	if (
		!Number.isSafeInteger(expiry) ||
		expiry < Date.now() ||
		expiry > Date.now() + 6000
	)
		throw new ForbiddenException();
	const actor = principal.safeParse(
		JSON.parse(
			Buffer.from(
				String(req.headers["x-actor"] ?? "e30="),
				"base64url",
			).toString(),
		),
	);
	if (
		!actor.success ||
		!(
			actor.data.permissions.includes("catalogue.read") ||
			(productsOnly && actor.data.permissions.includes("products.read"))
		)
	)
		throw new ForbiddenException();
	const u = actor.data;
	const c = await db.connect();
	try {
		await c.query("begin");
		await c.query(
			"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true),set_config('studio.request',$3,true)",
			[u.org, u.branch, req.headers["x-request-id"]],
		);
		const result = await fn(c, u);
		await c.query("commit");
		return result;
	} catch (e) {
		await c.query("rollback");
		throw e;
	} finally {
		c.release();
	}
}
const policy = z.object({
	mode: z.enum(["off", "offline", "readonly"]),
	version: z.number().int(),
	startsAt: z.iso.datetime(),
	message: z.string().max(180),
	estimatedRestoreAt: z.iso.datetime().optional(),
});
export function maintenance(service: string) {
	const name =
		(process.env.POLICY_DIR ?? "../../.local/maintenance") +
		"/" +
		service +
		".json";
	let last: z.infer<typeof policy> | undefined;
	return () => {
		try {
			const current = policy.parse(JSON.parse(readFileSync(name, "utf8")));
			if (!last || current.version >= last.version) last = current;
		} catch (e) {
			if (!last && (e as NodeJS.ErrnoException).code !== "ENOENT")
				return { mode: "offline", message: "Maintenance settings unavailable" };
		}
		return last &&
			Date.parse(last.startsAt) <= Date.now() &&
			last.mode !== "off"
			? last
			: undefined;
	};
}
export function send(res: ServerResponse, status: number, data: unknown) {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json");
	res.end(JSON.stringify(data));
}
export function protect(
	app: INestApplication,
	service: keyof typeof ports,
	db?: Pool,
) {
	app.getHttpAdapter().getInstance().disable("x-powered-by");
	const key = process.env.SERVICE_KEY;
	if (service !== "gateway" && !key?.match(/^[a-f0-9]{64}$/))
		throw Error("Missing service credential");
	const mode = maintenance(service);
	let active = 0,
		shutdown = false,
		checked = 0,
		ready = true,
		ok = 0,
		failed = 0;
	app.use(async (req: Request, res: ServerResponse, next: () => void) => {
		const id =
			service === "gateway"
				? randomUUID()
				: String(req.headers["x-request-id"] ?? randomUUID());
		req.headers["x-request-id"] = id;
		const span = trace(
			service,
			id,
			service === "gateway"
				? undefined
				: String(req.headers["x-parent-span"] ?? "") || undefined,
		);
		req.headers["x-parent-span"] = span.spanId;
		res.once("finish", () => span.finish(res.statusCode));

		res.setHeader("X-Content-Type-Options", "nosniff");
		res.setHeader(
			"Content-Security-Policy",
			"default-src 'none'; frame-ancestors 'none'",
		);
		res.setHeader("X-Request-Id", id);
		res.setHeader("Cache-Control", "no-store");
		const path = req.url?.split("?")[0];
		if (path === "/health/live" || path === "/health/startup")
			return send(res, 200, { status: "operational" });
		const restriction = mode();
		if (path === "/health/ready" || path === "/health/dependencies") {
			if (
				path.endsWith("dependencies") &&
				(!key || req.headers.authorization !== `Bearer ${key}`)
			)
				return send(res, 403, {});
			if (db && Date.now() - checked > 3000) {
				checked = Date.now();
				try {
					await db.query("select 1");
					ready = true;
				} catch {
					ready = false;
				}
			}
			const status =
				!ready || shutdown
					? "unavailable"
					: restriction
						? "maintenance"
						: "operational";
			return send(
				res,
				ready && !shutdown ? 200 : 503,
				path.endsWith("dependencies")
					? {
							status,
							ok,
							failed,
							active,
							pool: db?.totalCount,
							waiting: db?.waitingCount,
							version: process.env.VERSION,
						}
					: { status },
			);
		}
		if (service !== "gateway" && req.headers.authorization !== `Bearer ${key}`)
			return send(res, 403, { message: "Forbidden" });
		if (shutdown || active >= (service === "gateway" ? 96 : 32))
			return send(res, 503, { code: "BUSY", message: "Try again later" });
		if (
			restriction &&
			(restriction.mode === "offline" || req.method !== "GET")
		) {
			return send(res, 503, {
				code: "MAINTENANCE",
				feature: service,
				message: restriction.message,
				estimatedRestoreAt:
					"estimatedRestoreAt" in restriction
						? restriction.estimatedRestoreAt
						: undefined,
			});
		}
		active++;
		const start = Date.now();
		res.once("close", () => {
			active--;
			if (res.statusCode >= 500) failed++;
			else ok++;
			log.info({
				id,
				status: res.statusCode,
				ms: Date.now() - start,
				method: req.method,
			});
		});
		next();
	});
	for (const signal of ["SIGTERM", "SIGINT"])
		process.once(signal, async () => {
			shutdown = true;
			setTimeout(() => process.exit(1), 9000).unref();
			await app.close();
			await db?.end();
		});
}
export async function listen(app: INestApplication, name: keyof typeof ports) {
	await app.listen(
		Number(process.env.PORT ?? ports[name]),
		process.env.BIND ?? "127.0.0.1",
	);
	log.info({ name }, "Ready");
}
