import type { Pool } from "pg";

import { sendFree } from "./free-alerts";
export async function dispatch(pool: Pool, flags: string[]) {
	const c = await pool.connect();
	try {
		await c.query("begin");
		const job = (
			await c.query(
				`select * from showroom_ops.delivery where status in ('Queued','Retry') and available<=now() order by available limit 1 for update skip locked`,
			)
		).rows[0];
		if (!job) {
			await c.query("commit");
			return;
		}
		let status = "Simulated",
			reason = "";
		if (
			!flags.includes(job.channel.toLowerCase()) ||
			(job.quote && !flags.includes("sharing"))
		) {
			status = "Cancelled";
			reason = "Channel disabled";
		} else if (job.external_route) {
			({ status, reason } = flags.includes("free-alerts")
				? await sendFree(pool, c, job)
				: { status: "Cancelled", reason: "External delivery disabled" });
		} else if (!job.address) {
			status = "Failed";
			reason = "Missing contact details";
		} else if (job.channel === "Email" && flags.includes("mailpit")) {
			try {
				const res = await fetch("http://mailpit:8025/api/v1/send", {
					method: "POST",
					redirect: "error",
					signal: AbortSignal.timeout(3000),
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						From: { Email: "studio@example.test" },
						To: [{ Email: job.address }],
						Subject: job.event,
						Text: job.body,
					}),
				});
				if (!res.ok) throw Error();
				status = "Captured";
			} catch {
				status = job.attempts >= 4 ? "Failed" : "Retry";
				reason = "Local mail capture unavailable";
			}
		}
		await c.query(
			"update showroom_ops.delivery set attempts=attempts+1,status=$2,reason=$3,available=now()+least(3600,power(2,least(attempts,9))*10)*interval '1 second' where id=$1 and org=$4 and branch=$5",
			[job.id, status, reason, job.org, job.branch],
		);
		await c.query(
			"insert into showroom_ops.attempt(org,branch,delivery,status,reason) values($1,$2,$3,$4,$5)",
			[job.org, job.branch, job.id, status, reason],
		);
		await c.query("commit");
	} catch (e) {
		await c.query("rollback");
		throw e;
	} finally {
		c.release();
	}
}
