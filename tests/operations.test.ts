import { expect, it } from "vitest";
import {
	profile,
	operation,
	siteFields,
	allocation,
	netPay,
	paid,
	totalBill,
	type Person,
	type Entry,
	type Workspace,
	type Invoice,
} from "../packages/validation/operations";
import {
	directoryPage,
	packPage,
	unpackPage,
	summary,
	totals,
} from "../packages/validation/reports";
const person = (id: string, kind: Person["kind"] = "customer"): Person => ({
	id,
	kind,
	name: id,
	active: true,
	email: `${id}@example.org`,
	registered: "2026-01-01",
	permissions: [],
	role: kind,
	version: 1,
	profile: profile.parse({
		code: id,
		name: id,
		salary: "1300",
		commission: "100.01",
		allowances: "20",
		deductions: "0.02",
	}),
});
const day = "2026-12-15";
const bill: Invoice = {
	id: "bill",
	kind: "invoice",
	day,
	number: "T-1",
	person: "Guest",
	vehicle: "EXAMPLE",
	reference: "job",
	taxType: "GST",
	notes: "",
	lines: [
		{
			name: "Lamp",
			quantity: 2,
			price: "9.99",
			tax: "1.01",
			category: "Lighting",
			warranty: "",
		},
	],
};
const entries: Entry[] = [
	{
		id: "job",
		kind: "job",
		lead: "A",
		assistant: "B",
		share: 33,
		vehicle: "EXAMPLE",
		service: "Light",
		person: "Guest",
		day,
		notes: "",
	},
	{ id: "done", kind: "complete", reference: "job", day },
	bill,
	{
		kind: "payment",
		day,
		reference: "bill",
		amount: "10",
		receipt: "",
		method: "Cash",
		id: "deposit",
	},
];
const w: Workspace = {
	people: [person("Guest"), person("A", "staff"), person("B", "staff")],
	entries,
};
it("allocates every paise once even with a fractional split", () => {
	expect(totalBill(bill.lines)).toBe(2099n);
	expect(allocation(2099n, 33)).toEqual({ direct: 1407n, assisted: 692n });
	const report = w.people.slice(1).map((p) => summary(p, w));
	expect(report[0].completed).toBe(1);
	expect(report[1].assisted).toBe(692n);
	expect(totals(report).revenue).toBe(2099n);
	expect(netPay(w.people[1].profile)).toBe(141999n);
	expect(paid(entries, "bill")).toBe(1000n);
	expect(summary(w.people[0], w).balance).toBe(1099n);
});
it("keeps filtered and lifetime totals distinct across directory pages and exports", () => {
	const many = {
		entries,
		people: [
			...w.people,
			...Array.from({ length: 31 }, (_, i) => person(`Guest${i}`)),
		],
	};
	const args = {
		staff: false,
		filters: {},
		sort: "bills" as const,
		desc: true,
		page: 1,
		exportAll: false,
	};
	const page = unpackPage(packPage(directoryPage(many, args)));
	expect(page.rows).toHaveLength(15);
	expect(page.count).toBe(32);
	expect(page.all.bills).toBe(2099n);
	expect(directoryPage(many, { ...args, exportAll: true }).rows).toHaveLength(
		32,
	);
	const filtered = directoryPage(many, {
		...args,
		page: 0,
		filters: { query: "Guest1" },
	});
	expect(filtered.all.bills).toBe(2099n);
	expect(filtered.sums.bills).toBe(0n);
	expect(
		directoryPage(many, {
			...args,
			page: 0,
			filters: { category: "Lighting", payment: "Outstanding" },
		}).count,
	).toBe(1);
});
it("rejects unsafe web links, invalid dates and excess precision", () => {
	expect(
		siteFields.safeParse({
			type: "contact",
			title: "Contact",
			map: "javascript:alert(0)",
		}).success,
	).toBe(false);
	expect(
		profile.safeParse({ name: "A", code: "A", salary: "99.999" }).success,
	).toBe(false);
	expect(
		operation.safeParse({
			kind: "paid",
			reference: crypto.randomUUID(),
			day: "2026-02-30",
		}).success,
	).toBe(false);
});

it("keeps issued pay independent of later salary edits", async () => {
	const { documentText } = await import("../apps/web/app/document-pdf");
	const pay = {
		salary: "30000",
		allowances: "5000",
		commission: "0",
		deductions: "0",
	};
	const slip = {
		id: "slip",
		person: "employee",
		kind: "payslip" as const,
		month: "2026-12",
		day: "2026-12-20",
		pay,
		total: "35000",
		snapshot: {
			name: "Example",
			email: "",
			mobile: "",
			code: "EMP",
			address: "",
			gstin: "",
			showroom: "North Studio",
			businessAddress: "",
			businessPhone: "",
		},
	};
	expect(netPay({ ...pay, salary: "35000" })).toBe(4000000n);
	const text = documentText(slip, [
		{ kind: "paid", reference: slip.id, day: slip.day, id: "payment" },
	]);
	expect(text).toContain("MonsterTheCarWorld");
	expect(text).not.toContain("North Studio");
	expect(text).toContain("Net pay  ₹35,000.00");
	expect(text).toContain("Paid");
});

import {
	orderAccess,
	orderCustomers,
	placeOrder,
} from "../apps/identity/operations";
it("restricts customer orders to admins and explicitly delegated staff", async () => {
	const actor = {
		org: "org",
		branch: "branch",
		role: "Inventory",
		permissions: ["workspace.read"],
		id: crypto.randomUUID(),
		showroom: "Test",
	};
	const person = crypto.randomUUID();
	let granted = false;
	const writes: unknown[][] = [];
	const db = {
		async query(sql: string, args: unknown[]) {
			if (sql.includes("orderAdmin")) {
				expect(args).toEqual([actor.org, actor.branch, actor.id]);
				return { rowCount: granted ? 1 : 0 };
			}
			if (sql.includes("union all select id,false"))
				return {
					rows: [
						{ id: person, kind: "customer", name: "Example", active: true },
						{
							id: actor.id,
							kind: "staff",
							name: "Example staff",
							active: true,
						},
					],
				};
			if (sql.startsWith("insert")) writes.push(args);
			return {
				rows: sql.startsWith("insert into identity_service.record")
					? [{ id: "order" }]
					: [],
			};
		},
	} as unknown as Parameters<typeof placeOrder>[0];
	const data = {
		person,
		vehicle: "Example car",
		items: [{ name: "Seat covers", quantity: 2 }],
	};
	await expect(placeOrder(db, actor, data)).rejects.toThrow("Forbidden");
	await expect(orderCustomers(db, actor)).rejects.toThrow("Forbidden");
	granted = true;
	for (const role of ["Customer", "Technician", "Worker", "Mechanic"]) {
		await expect(placeOrder(db, { ...actor, role }, data)).rejects.toThrow(
			"Forbidden",
		);
	}
	expect(
		await orderAccess(db, {
			...actor,
			role: "Administrator",
			permissions: ["accounts.manage"],
		}),
	).toBe(true);
	await expect(
		placeOrder(db, actor, { ...data, lead: person }),
	).rejects.toThrow("Bad Request");
	await expect(
		placeOrder(db, actor, { ...data, person: crypto.randomUUID() }),
	).rejects.toThrow("Forbidden");
	expect(writes).toHaveLength(0);
	await expect(placeOrder(db, actor, data)).resolves.toEqual({
		ok: true,
		id: "order",
	});
	expect(writes[0][6]).toMatchObject({
		kind: "job",
		lead: actor.id,
		person,
		service: "Seat covers × 2",
	});
	expect(writes[1][3]).toBe("job.record.order");
	granted = false;
	await expect(placeOrder(db, actor, data)).rejects.toThrow("Forbidden");
});

it("requires prices, issues an unpaid invoice on completion and reuses an existing bill", async () => {
	const { record } = await import("../apps/identity/operations");
	const id = crypto.randomUUID(),
		person = crypto.randomUUID(),
		actor = {
			id: crypto.randomUUID(),
			org: "org",
			branch: "branch",
			showroom: "Sample",
		};
	const job = {
		id,
		kind: "job",
		day,
		person,
		vehicle: "Test car",
		service: "Lights",
		lead: actor.id,
	};
	const entries: Record<string, unknown>[] = [job];
	const db = {
		async query(sql: string, args: unknown[]) {
			if (sql.includes("union all select id,false"))
				return {
					rows: [
						{
							id: person,
							kind: "customer",
							active: true,
							name: "Sample customer",
						},
					],
				};
			if (
				sql.includes(
					"from identity_service.record r left join identity_service.current_team",
				)
			)
				return { rows: entries.map((data) => ({ id: data.id, data })) };
			if (sql.startsWith("insert into identity_service.record")) {
				const row = { ...(args[6] as object), id: crypto.randomUUID() };
				entries.push(row);
				return { rows: [row] };
			}
			return { rows: [] };
		},
	} as unknown as Parameters<typeof record>[0];
	const complete = { kind: "complete", reference: id, day };
	await expect(record(db, actor, complete)).rejects.toThrow();
	expect(entries).toHaveLength(1);
	await record(db, actor, {
		...complete,
		billingLines: [{ name: "Lights", quantity: 2, price: "500.25" }],
	});
	expect(entries.map((e) => e.kind)).toEqual(["job", "invoice", "complete"]);
	expect(entries[1]).toMatchObject({
		person,
		reference: id,
		day,
		total: "1000.50",
		taxType: "Non-GST",
	});
	await expect(record(db, actor, complete)).rejects.toThrow();
	entries.pop();
	await record(db, actor, complete);
	expect(entries.map((e) => e.kind)).toEqual(["job", "invoice", "complete"]);
});

it("validates logo content, checks branding versions and audits the change", async () => {
	const { saveBrand } = await import("../apps/identity/operations");
	const writes: unknown[][] = [];
	const c = {
		async query(sql: string, args: unknown[]) {
			if (sql.startsWith("insert")) writes.push(args);
			return { rowCount: 0, rows: [] };
		},
	} as unknown as Parameters<typeof saveBrand>[0];
	const u = { org: "org", branch: "branch", id: "admin", showroom: "Sample" };
	const brand = { version: 0, name: "Sample Garage", logo: "" };
	await expect(saveBrand(c, u, { ...brand, name: " " })).rejects.toThrow();
	await expect(
		saveBrand(c, u, { ...brand, logo: "PHN2Zz4=" }),
	).rejects.toThrow();
	await expect(saveBrand(c, u, { ...brand, version: 1 })).rejects.toThrow();
	expect(writes).toHaveLength(0);
	await expect(
		saveBrand(c, u, { ...brand, logoSize: "huge" }),
	).rejects.toThrow();
	await expect(
		saveBrand(c, u, { ...brand, showName: "false" }),
	).rejects.toThrow();
	await expect(saveBrand(c, u, brand)).resolves.toEqual({
		...brand,
		version: 1,
	});
	expect(writes[1]).toEqual(["org", "branch", "admin", "branding.update"]);
	for (const logoSize of [23, 161, 44.5])
		await expect(saveBrand(c, u, { ...brand, logoSize })).rejects.toThrow();
	const display = {
		name: "",
		logo: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
		logoSize: 94,
		showName: false,
	};
	expect(await saveBrand(c, u, { ...brand, ...display })).toMatchObject(
		display,
	);
	expect(writes[2][2]).toMatchObject(display);
});

it("assigns multiple active workers without sharing revenue or changing a completed team", async () => {
	const { record } = await import("../apps/identity/operations");
	const id = crypto.randomUUID(),
		lead = crypto.randomUUID(),
		workers = Array.from({ length: 3 }, () => crypto.randomUUID());
	const actor = { id: lead, org: "org", branch: "branch", showroom: "Sample" };
	const job = { id, kind: "job", lead, teamRevision: 0 };
	const rows = [{ id, data: job as object }];
	const writes: unknown[][] = [];
	const db = {
		async query(sql: string, args: unknown[]) {
			if (sql.includes("union all select id,false"))
				return {
					rows: [lead, ...workers].map((id) => ({
						id,
						kind: "staff",
						active: true,
						name: "Example",
					})),
				};
			if (
				sql.includes(
					"from identity_service.record r left join identity_service.current_team",
				)
			)
				return { rows };
			if (sql.startsWith("insert")) writes.push(args);
			return { rows: [] };
		},
	} as unknown as Parameters<typeof record>[0];
	const change = { kind: "workers", job: id, revision: 0, workers };
	for (const invalid of [
		[lead],
		[workers[0], workers[0]],
		[crypto.randomUUID()],
	])
		await expect(
			record(db, actor, { ...change, workers: invalid }),
		).rejects.toThrow();
	await expect(record(db, actor, { ...change, revision: 1 })).rejects.toThrow();
	expect(writes).toHaveLength(0);
	await record(db, actor, change);
	expect(writes[0]).toEqual(["org", "branch", id, 1, workers, lead]);
	expect(writes[1][3]).toBe("job.workers." + id + ".1");
	rows.push({
		id: crypto.randomUUID(),
		data: { kind: "complete", reference: id },
	});
	await expect(record(db, actor, change)).rejects.toThrow();
	const worker = person(workers[0], "staff");
	const stats = summary(worker, {
		people: [worker],
		entries: entries.map((e) => (e.kind === "job" ? { ...e, workers } : e)),
	});
	expect(stats).toMatchObject({
		assigned: 1,
		completed: 1,
		revenue: BigInt(0),
	});
});

import { commission } from "../packages/validation/showroom";
import { finance } from "../apps/identity/showroom";
import { dispatch } from "../apps/worker/showroom";

it("uses half-up paise and requires settlement and a fresh approval after a refund", () => {
	expect(commission("100000", "5")).toBe("5000.00");
	expect(commission("0.10", "5")).toBe("0.01");
	const d = {
		job: crypto.randomUUID(),
		request: crypto.randomUUID(),
		revision: 0,
		notes: "Test",
	};
	const r: Parameters<typeof finance>[0] = {
		history: [],
		total: "100000",
		received: "1000",
	};
	r.history.push(
		finance(r, { ...d, action: "propose", rate: "5", amount: "100000" }),
	);
	expect(() => finance(r, { ...d, action: "approve" })).toThrow();
	r.received = r.total;
	r.history.push(finance(r, { ...d, action: "approve" }));
	const pay = {
		...d,
		action: "pay" as const,
		amount: "2500",
		method: "Cash",
		reference: "TEST",
		date: "2020-01-01",
	};
	expect(() => finance(r, { ...pay, amount: "5000.01" })).toThrow();
	r.history.push(finance(r, pay));
	r.history.push(finance(r, { ...d, action: "refund", amount: "15000" }));
	expect(() => finance(r, pay)).toThrow();
	expect(r.history.at(-1)?.paid).toBe("2500.00");
});
it("keeps failed and simulated deliveries distinct from confirmed delivery", async () => {
	const row = { channel: "SMS", address: "0000000000", attempts: 0 };
	const writes: unknown[][] = [];
	const pool = {
		connect: async () => ({
			release() {},
			async query(sql: string, args: unknown[]) {
				if (sql.startsWith("update")) writes.push(args);
				return { rows: [row] };
			},
		}),
	} as unknown as Parameters<typeof dispatch>[0];
	await dispatch(pool, ["sms"]);
	row.address = "";
	await dispatch(pool, ["sms"]);
	await dispatch(pool, []);
	expect(writes.map((r) => r[1])).toEqual(["Simulated", "Failed", "Cancelled"]);
});

it("uses the new default name and keeps logo-only and custom branding", async () => {
	const { displayBrand, defaults } = await import("../apps/web/app/brand-data");
	expect(displayBrand(defaults).name).toBe("MonsterTheCarWorld");
	const logoOnly = {
		name: "MONSTER THE CAR WORLD",
		version: 1,
		showName: false,
		logo: "logo",
	};
	expect(displayBrand(logoOnly)).toEqual({ ...logoOnly, name: defaults.name });
	expect(displayBrand({ ...logoOnly, name: "Jury Studio" }).name).toBe(
		"Jury Studio",
	);
	expect(displayBrand({ ...logoOnly, name: "" }).showName).toBe(false);
});
