import { Worker, Queue } from "bullmq";
import { createServer } from "node:http";
import { database, log, maintenance, send } from "../../packages/runtime";
const connection = { url: process.env.REDIS_URL };
const mode = maintenance("worker");
const demo = process.env.DEMO_HOST === "render";
const idle = demo ? { drainDelay: 60, stalledInterval: 120000 } : {};
const health = new Worker(
	"studio-health",
	async (job) => {
		if (job.name !== "ping") throw Error("Unknown job");
		return "pong";
	},
	{ connection, ...idle },
);
health.on("error", () => log.error("Health queue unavailable"));
const db = process.env.SERVICE_DB ? database(3) : null;
const queue = new Queue("studio-delivery", {
	connection: { ...connection, maxRetriesPerRequest: 1 },
});
queue.on("error", () => log.error("Delivery transport unavailable"));
const consumer = new Worker(
	"studio-delivery",
	async (job) => {
		if (!db || mode()) throw Error("Processing paused");
		const result = await db.query(
			`with received as (
 insert into delivery.receipt(id) select id from delivery.outbox where id=$1 and version=1 and dead is null
 on conflict do nothing returning id)
 update delivery.outbox set done=now() where id=$1 and done is null and id in(select id from received)`,
			[job.data.id],
		);
		if (!result.rowCount) {
			const existing = await db.query(
				"select 1 from delivery.receipt where id=$1",
				[job.data.id],
			);
			if (!existing.rowCount) throw Error("Unsupported or quarantined event");
		}
	},
	{ connection, ...idle, concurrency: 3, autorun: Boolean(db) },
);
consumer.on("error", () => log.error("Consumer unavailable"));
consumer.on("failed", () => log.warn("Delivery failed"));
let busy = false,
	ready = false,
	closing = false;
async function relay() {
	if (!db || busy || closing) return;
	busy = true;
	try {
		if (mode()) {
			ready = false;
			return;
		}
		if (
			(!demo ||
				(
					await db.query(
						"select 1 from delivery.outbox where done is null and dead is null and available<=now() limit 1",
					)
				).rowCount) &&
			(await queue.count()) > 500
		) {
			ready = false;
			return;
		}
		await db.query(
			"update delivery.outbox set dead=now() where done is null and dead is null and attempts>=6 and available<=now()",
		);
		const batch =
			await db.query(`update delivery.outbox set attempts=attempts+1,available=now()+((5*power(2,attempts)+random())*interval '1 second')
 where id in(select id from delivery.outbox where available<=now() and dead is null and done is null order by available limit 20 for update skip locked) returning id,attempts`);
		for (const event of batch.rows)
			await queue.add(
				"receipt",
				{ id: event.id },
				{
					jobId: `${event.id}-${event.attempts}`,
					attempts: 2,
					backoff: { type: "exponential", delay: 500, jitter: 0.4 },
					removeOnComplete: true,
					removeOnFail: 50,
				},
			);
		ready = true;
	} catch {
		ready = false;
		log.error("Relay delayed");
	} finally {
		busy = false;
	}
}
const timer = setInterval(relay, demo ? 12000 : 1500);
const server = createServer((req, res) => {
	if (req.url === "/health/live" || req.url === "/health/startup")
		return send(res, 200, { status: "operational" });
	if (req.url !== "/health/ready") return send(res, 404, {});
	send(res, ready || mode() ? 200 : 503, {
		status: mode() ? "maintenance" : ready ? "operational" : "degraded",
	});
});
if (db)
	server.listen(
		Number(process.env.PORT ?? 3104),
		process.env.BIND ?? "127.0.0.1",
	);
for (const signal of ["SIGTERM", "SIGINT"])
	process.once(signal, async () => {
		closing = true;
		clearInterval(timer);
		server.close();
		setTimeout(() => process.exit(1), 9000).unref();
		await Promise.all([health.close(), consumer.close(), queue.close()]);
		await db?.end();
	});

import { dispatch } from "./showroom";
const flags = process.env.SHOWROOM_FEATURES?.split(",") ?? [];
if (db && flags.includes("notifications")) {
	let sending = false;
	setInterval(
		async () => {
			if (closing || mode() || sending) return;
			sending = true;
			try {
				await dispatch(db, flags);
			} catch {
				log.error("Showroom delivery delayed");
			} finally {
				sending = false;
			}
		},
		demo ? 15000 : 1200,
	).unref();
}
