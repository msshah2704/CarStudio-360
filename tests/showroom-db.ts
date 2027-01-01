// Local synthetic fixtures only. Keep every write inside a rolled-back transaction.
import { Pool } from "pg";
import { strict as assert } from "node:assert";
import { randomUUID as id } from "node:crypto";
import { record, placeOrder } from "../apps/identity/operations";
import { showroom } from "../apps/identity/showroom";
import { accountCreated, alertTeam } from "../apps/identity/alerts";
async function run() {
	// biome-ignore lint/suspicious/noUndeclaredEnvVars: standalone local test outside Turbo
	const url = process.env.DATABASE_URL;
	assert(url);
	assert(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
	process.env.SHOWROOM_FEATURES =
		"referrals,commissions,tasks,notifications,quotes,sharing,email,sms,whatsapp,free-alerts,push";
	const pool = new Pool({ connectionString: url }),
		c = await pool.connect();
	try {
		await c.query("begin");
		const org = id(),
			branch = id(),
			customer = id(),
			day = "2026-01-01";
		await c.query("insert into organization values($1,'QA')", [org]);
		await c.query("insert into showroom values($1,$2,'QA')", [branch, org]);
		async function actor(role: string) {
			const principal = id(),
				member = id(),
				employee = id(),
				rid = id();
			await c.query(
				"insert into staff(id,email,password) values($1,$2,'disabled')",
				[principal, principal + "@example.test"],
			);
			await c.query(
				"insert into employee(id,org,principal,name) values($1,$2,$3,$4)",
				[employee, org, principal, role],
			);
			await c.query("insert into role(id,org,name) values($1,$2,$3)", [
				rid,
				org,
				role,
			]);
			if (role === "Owner")
				await c.query(
					"insert into role_permission values($1,$2,'accounts.manage')",
					[org, rid],
				);
			await c.query(
				"insert into membership(id,org,branch,employee_id,role_id) values($1,$2,$3,$4,$5)",
				[member, org, branch, employee, rid],
			);
			return {
				id: member,
				email: principal + "@example.test",
				org,
				branch,
				role,
				name: role,
				permissions: role === "Owner" ? ["accounts.manage"] : [],
				showroom: "QA",
			};
		}
		const admin = await actor("Owner"),
			worker = await actor("Technician"),
			client = {
				...admin,
				email: customer + "@example.test",
				id: customer,
				role: "Customer",
				permissions: [],
			};
		await c.query(
			"insert into identity_service.customer(id,org,branch,email,name,password) values($1,$2,$3,$4,'Test customer','disabled')",
			[customer, org, branch, customer + "@example.test"],
		);
		await c.query("set local role studio_identity");
		await c.query(
			"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
			[org, branch],
		);
		const write = (body: object, u = admin) => showroom(c, u, "write", body);
		const policy = {
			assignmentPush: true,
			assignmentEmail: false,
			completionEmail: true,
			accountEmail: true,
		};
		const change = { action: "deliveryPolicy", policy };
		await assert.rejects(write(change, worker));
		await assert.rejects(write(change, client));
		const subscribe = (
			actor: typeof worker,
			session: string,
			token: string | null,
		) => showroom(c, actor, "write", { action: "notifyPush", token }, session);
		await assert.rejects(subscribe(worker, "mobile", "a".repeat(65)));
		await accountCreated(c, admin, customer, client.email, true);
		assert.equal(
			(await c.query("select * from showroom_ops.delivery")).rowCount,
			0,
		);
		await write(change);
		await accountCreated(c, admin, customer, client.email, true);
		await accountCreated(c, admin, worker.id, worker.email, false);
		await subscribe(worker, "mobile", "a".repeat(65));
		await subscribe(worker, "laptop", "b".repeat(65));
		await subscribe(worker, "tablet", "c".repeat(65));
		await subscribe(admin, "other", "d".repeat(65));
		await assert.rejects(subscribe(client, "customer", "e".repeat(65)));
		const partner = await write({
			action: "partner",
			data: {
				name: "Example",
				type: "Dealership",
				company: "Test",
				branch: "City",
				mobile: "0000000000",
				email: "",
				whatsapp: "",
				address: "",
				brand: "",
				contact: "",
				active: true,
			},
		});
		assert(partner && "id" in partner);
		const input = {
			partner: partner.id,
			request: id(),
			person: customer,
			vehicle: "Test",
			items: [{ name: "Coating", quantity: 1 }],
		};
		const job = (await placeOrder(c, admin, input)).id;
		assert.equal((await placeOrder(c, admin, input)).id, job);
		assert.equal(
			(await c.query("select * from showroom_ops.referral where job=$1", [job]))
				.rowCount,
			1,
		);
		await write({ action: "attach", partner: partner.id, job });
		await record(c, admin, {
			kind: "workers",
			job,
			revision: 0,
			workers: [worker.id],
		});
		await c.query("savepoint reassignment_test");
		await alertTeam(c, admin, job, "Assigned", [worker.id]);
		assert.equal(
			(
				await c.query(
					"select * from showroom_ops.delivery where channel='Push' and status='Queued'",
				)
			).rowCount,
			3,
		);
		await record(c, admin, { kind: "workers", job, revision: 1, workers: [] });
		assert.equal(
			(
				await c.query(
					"select * from showroom_ops.delivery where channel='Push' and status='Queued'",
				)
			).rowCount,
			0,
		);
		await alertTeam(c, admin, job, "Assigned", [worker.id]);
		assert.equal(
			(
				await c.query(
					"select * from showroom_ops.delivery where channel='Push' and status='Queued'",
				)
			).rowCount,
			0,
		);
		await c.query("rollback to reassignment_test");
		const tasks = await showroom(c, worker, "tasks");
		assert(tasks && "work" in tasks && tasks.work?.length === 1);
		await write(
			{
				action: "task",
				job,
				worker: worker.id,
				status: "Completed",
				description: "Coating × 1",
				revision: 0,
			},
			worker,
		);
		assert.equal(
			(
				await c.query(
					"select * from identity_service.record where kind='invoice'",
				)
			).rowCount,
			0,
		);
		await record(c, admin, {
			kind: "complete",
			reference: job,
			day: "2030-01-01",
			billingLines: [{ name: "Coating", price: "100000", quantity: 1 }],
		});
		const rows = await showroom(c, admin, "referrals");
		assert(rows && "records" in rows && rows.records?.length === 1);
		const ref = rows.records[0];
		const proposal = {
			action: "propose",
			job,
			amount: "100000",
			rate: "5",
			revision: 0,
			request: id(),
		};
		await assert.rejects(write(proposal, worker));
		await write(proposal);
		await assert.rejects(write(proposal));
		const approval = { action: "approve", job, revision: 1, request: id() };
		await assert.rejects(write(approval));
		await record(c, admin, {
			kind: "payment",
			day: "2030-01-01",
			reference: ref.invoice,
			method: "Cash",
			amount: "100000",
			receipt: "",
		});
		await write(approval);
		await write({
			action: "pay",
			job,
			revision: 2,
			request: id(),
			method: "Cash",
			date: day,
			reference: "TX",
			amount: "2500",
		});
		await write({
			action: "refund",
			job,
			revision: 3,
			request: id(),
			amount: "10",
			notes: "Correction",
		});
		const after = await showroom(c, admin, "referrals");
		assert(after && "records" in after && after.records);
		assert.equal(after.records[0].history.at(-1).status, "Adjustment required");
		assert.equal(after.records[0].history.at(-1).paid, "2500.00");
		for (const e of (await c.query("select * from showroom_ops.event")).rows)
			await alertTeam(
				c,
				{ ...admin, id: e.actor },
				e.job,
				e.kind,
				e.targets ?? undefined,
				e.description,
			);
		assert.equal(
			(
				await c.query("select * from showroom_ops.notice where recipient=$1", [
					worker.id,
				])
			).rowCount,
			1,
		);
		const inbox = await showroom(c, client, "inbox");
		assert(Array.isArray(inbox));
		assert.deepEqual(inbox.map((x) => x.event).sort(), [
			"Booking confirmed",
			"Completed",
			"Invoice generated",
			"Payment received",
		]);
		await write({ action: "read", seen: true }, client);
		assert.equal(
			(
				await c.query(
					"select count(*)::int as n from showroom_ops.customer_notice where seen",
				)
			).rows[0].n,
			4,
		);
		assert.equal(
			(await c.query("select * from showroom_ops.notice where seen")).rowCount,
			0,
		);
		const external = (
			await c.query(
				"select * from showroom_ops.delivery where external_route is not null",
			)
		).rows;
		assert.equal(
			external.filter((x) => x.event === "Account created").length,
			2,
		);
		assert.equal(
			external.filter((x) => x.external_route === "customer").length,
			1,
		);
		const pushed = external.filter((x) => x.channel === "Push");
		assert.equal(pushed.length, 3);
		assert.equal(new Set(pushed.map((x) => x.address)).size, 3);
		assert(
			pushed.every((x) => x.recipient === worker.id && x.event === "Assigned"),
		);
		assert(
			!external.some((x) => x.channel === "Email" && x.event === "Assigned"),
		);
		assert(
			external.some(
				(x) =>
					x.channel === "Email" &&
					x.recipient === admin.id &&
					x.event === "Task completed",
			),
		);
		await subscribe(worker, "laptop", null);
		assert.equal(
			(
				await c.query(
					"select * from showroom_ops.destination where recipient=$1",
					[worker.id],
				)
			).rowCount,
			2,
		);
		await write({ ...change, policy: { ...policy, assignmentEmail: true } });
		await alertTeam(c, admin, job, "Reassigned", [worker.id]);
		assert.equal(
			(
				await c.query(
					"select * from showroom_ops.delivery where event='Reassigned' and channel='Email' and recipient=$1",
					[worker.id],
				)
			).rowCount,
			1,
		);
		await write({ ...change, policy: { ...policy, assignmentPush: false } });
		assert.equal(
			(
				await c.query(
					"select * from showroom_ops.delivery where channel='Push' and status='Queued'",
				)
			).rowCount,
			0,
		);
		await showroom(c, worker, "inbox");
		await showroom(c, admin, "settings");
		const quote = id();
		await write({
			action: "quote",
			id: quote,
			customer,
			vehicle: "Test",
			vehicleId: "example",
			lines: [
				{
					id: "sku",
					name: "Mat",
					quantity: 1,
					price: "200",
					tax: "0",
					category: "",
					warranty: "",
				},
			],
		});
		const send = { action: "send", id: quote, via: ["Email"], request: id() };
		await write({
			action: "settings",
			event: "Quotation",
			via: ["Email", "WhatsApp"],
			template: "",
		});
		await assert.rejects(write(send));
		await write({ action: "consent", via: ["Email"] }, client);
		await write(send);
		await write(send);
		assert.equal(
			(
				await c.query("select * from showroom_ops.delivery where quote=$1", [
					quote,
				])
			).rowCount,
			1,
		);
		await c.query(
			"insert into identity_service.profile(org,branch,person,data) values($1,$2,$3,$4)",
			[org, branch, customer, { mobile: "+1 202 555 0100" }],
		);
		const manual = { action: "manual", id: quote, request: id() };
		await assert.rejects(write(manual));
		await write({ action: "consent", via: ["Email", "WhatsApp"] }, client);
		assert.match(
			((await write(manual)) as { url: string }).url,
			/^https:\/\/wa.me\/12025550100\?/,
		);
		await write({ action: "revoke", id: quote });
		await assert.rejects(write(send));
		await c.query("select set_config('studio.branch',$1,true)", [id()]);
		assert.equal(
			(await c.query("select * from showroom_ops.quote")).rowCount,
			0,
		);
		assert.equal(
			(await c.query("select * from showroom_ops.destination")).rowCount,
			0,
		);
		assert.equal(
			(await c.query("select * from showroom_ops.customer_notice")).rowCount,
			0,
		);
		console.log("Showroom DB checks passed");
	} finally {
		await c.query("rollback");
		c.release();
		await pool.end();
	}
}
run().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
