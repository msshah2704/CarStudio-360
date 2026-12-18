import { Worker } from "bullmq";
import pino from "pino";
const logger = pino();
const worker = new Worker(
	"studio-health",
	async (job) => {
		if (job.name !== "ping") throw Error("Unknown job");
		return "pong";
	},
	{ connection: { url: process.env.REDIS_URL } },
);
worker.on("ready", () => logger.info("Worker ready"));
worker.on("error", () => logger.error("Worker connection error"));
for (const signal of ["SIGTERM", "SIGINT"])
	process.once(signal, () => worker.close());
