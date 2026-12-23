// Run after pnpm build with node --env-file=.env.identity tests/reviews-db.mjs
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import pg from "pg";
import {
	change,
	list,
	published,
	attachments,
	submission,
} from "../apps/identity/dist/apps/identity/reviews.js";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
const connectionString = parseEnv(
	readFileSync(".env.identity", "utf8"),
).SERVICE_DB;
if (!connectionString || new URL(connectionString).hostname !== "127.0.0.1")
	throw Error("Local database required");
const c = new pg.Client({ connectionString });
await c.connect();
try {
	await c.query("begin");
	const { org, branch, id } = (
		await c.query(
			"select org,branch,m.id from identity_service.local_owner_setup s join membership m on m.id=s.member limit 1",
		)
	).rows[0];
	await c.query(
		"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
		[org, branch],
	);
	const customer = {
		org,
		branch,
		id: randomUUID(),
		role: "Customer",
		permissions: [],
	};
	const admin = {
		...customer,
		id,
		role: "Administrator",
		permissions: ["accounts.manage"],
	};
	const lead = { ...customer, id: randomUUID(), role: "Sales" },
		assistant = { ...lead, id: randomUUID() },
		other = { ...lead, id: randomUUID() };
	await c.query(
		"insert into identity_service.customer(id,org,branch,name,email,password) values($1,$2,$3,'Fixture',$4,'disabled')",
		[customer.id, org, branch, customer.id + "@example.org"],
	);
	async function record(kind, ref, data) {
		const key = randomUUID();
		await c.query(
			"insert into identity_service.record(org,branch,id,kind,person,reference,day,data,actor) values($1,$2,$3,$4,$5,$6,current_date,$7,$8)",
			[org, branch, key, kind, customer.id, ref, data, id],
		);
		return key;
	}
	for (const rating of [1, 2, 3, 4, 5]) {
		const job = await record("job", null, {
			lead: lead.id,
			assistant: assistant.id,
			service: "Example",
		});
		const invoice = await record("invoice", job, { number: randomUUID() });
		const input = {
			invoice,
			rating,
			displayName: "Tester",
			description: "Example",
			media: [],
		};
		assert(
			!submission.safeParse({
				...input,
				media: [{ kind: "Video", data: "AAAA" }],
			}).success,
		);
		await assert.rejects(change(c, customer, input, false));
		await record("complete", job, {});
		await assert.rejects(
			change(c, { ...customer, id: randomUUID() }, input, false),
		);
		await change(c, customer, input, false);
		await assert.rejects(change(c, customer, input, false));
		const row = (await list(c, customer)).find((r) => r.invoice === invoice);
		for (const actor of [admin, lead, assistant])
			assert((await list(c, actor)).some((r) => r.id === row.id));
		assert(!(await list(c, other)).some((r) => r.id === row.id));
		await assert.rejects(attachments(c, { id: row.id }, other));
		await assert.rejects(attachments(c, { id: row.id }));
		const set = (placement) => change(c, admin, { invoice, placement }, true);
		await assert.rejects(change(c, lead, { invoice, placement: "both" }, true));
		if (rating < 3) {
			await assert.rejects(set("both"));
			continue;
		}
		for (const placement of ["home", "reviews", "both", "private"]) {
			await set(placement);
			for (const page of ["home", "reviews"]) {
				const visible = (await published(c, page)).find((r) => r.id === row.id);
				assert.equal(
					Boolean(visible),
					placement === page || placement === "both",
				);
				if (visible)
					assert.deepEqual(Object.keys(visible).sort(), [
						"attachments",
						"description",
						"id",
						"name",
						"rating",
						"service",
					]);
			}
		}
	}
	console.log("Review scoping, completion, ratings and placements passed");
} finally {
	await c.query("rollback");
	await c.end();
}
