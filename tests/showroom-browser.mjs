import { firefox, webkit, chromium, expect } from "@playwright/test";
import { demoCars, demoExtras } from "../apps/web/app/demo/garage.ts";
import { tsImport } from "tsx/esm/api";
const { directoryPage, packPage } = await tsImport(
	"../packages/validation/reports.ts",
	import.meta.url,
);
const widths = [
	320, 375, 390, 430, 600, 768, 820, 1024, 1146, 1280, 1366, 1440, 1920, 2560,
];
const engine = process.argv[2] || "chrome";
const browser = await { chrome: chromium, firefox, webkit }[engine].launch(
	engine === "chrome" ? { channel: "chrome" } : {},
);
const features = [
	"referrals",
	"tasks",
	"commissions",
	"notifications",
	"quotes",
	"sharing",
];
const partner = {
	id: crypto.randomUUID(),
	data: {
		name: "Partner One",
		mobile: "0000000000",
		type: "Individual",
		active: true,
	},
};
const job = {
	id: crypto.randomUUID(),
	customer: "Client A",
	vehicle: "Example car",
	service: "Coating",
	day: "2026-01-01",
	people: [{ id: "a", name: "Technician" }],
	lead: "a",
};
const q = {
	id: crypto.randomUUID(),
	created: new Date().toISOString(),
	expires: new Date(Date.now() + 86400000).toISOString(),
	data: {
		customer: "Client A",
		vehicle: job.vehicle,
		showroom: "Example studio",
		lines: [{ name: "Coating", quantity: 1, price: "1000" }],
		total: "1000.00",
	},
};
const row = {
	...job,
	partner: partner.id,
	number: "INV-101",
	total: "1000",
	received: "1000",
	created: q.created,
	history: [],
};
const customer = { name: "Client A", id: crypto.randomUUID(), code: "TEST" };
const people = [customer, { id: "a", name: "Technician" }].map((person, i) => ({
	...person,
	active: true,
	kind: i ? "staff" : "customer",
	email: "qa@example.test",
	profile: {
		code: "QA-01",
		mobile: "0000000000",
		joined: job.day,
		vehicles: [],
		salary: "0",
		commission: "0",
		allowances: "0",
		deductions: "0",
	},
}));
const workspace = {
	people,
	entries: [
		{
			...job,
			kind: "job",
			person: customer.id,
			share: 0,
			workers: [],
			teamRevision: 0,
		},
		{
			kind: "invoice",
			id: crypto.randomUUID(),
			person: customer.id,
			snapshot: customer,
			day: job.day,
			number: "INV-TEST-001",
			lines: q.data.lines.map((l) => ({ ...l, tax: "0", category: "Service" })),
			total: "1000",
		},
	],
};
try {
	const page = await browser.newPage({ baseURL: "http://localhost:3000" });
	page.setDefaultTimeout(5000);
	const errors = [],
		writes = [];
	page.on("pageerror", (e) => errors.push(e.message));
	let role = "Owner";
	await page.route("**/api/v1/**", (r) => {
		const req = r.request(),
			path = req.url().split("/v1/")[1];
		let json = [];
		if (path === "me")
			json = {
				name: "Test",
				role,
				features,
				permissions:
					role === "Owner"
						? ["accounts.manage", "workspace.read"]
						: ["workspace.read"],
				canOrder: role === "Owner",
			};
		if (path === "operations") json = workspace;
		if (path === "operations/directory")
			json = { page: packPage(directoryPage(workspace, req.postDataJSON())) };
		if (path === "studio") json = demoCars;
		if (path.startsWith("studio?")) json = demoExtras;
		if (path === "staff/order-customers") json = [customer];
		if (path === "staff/orders") json = { id: job.id };
		if (path === "showroom/partners") json = [partner];
		if (path === "showroom/referrals")
			json = { partners: [partner], records: [row], unlinked: [] };
		if (path === "showroom/tasks") json = { work: [job], tasks: [], self: "a" };
		if (path === "showroom/settings") json = { settings: [], deliveries: [] };
		if (path === "showroom/inbox")
			json = [
				{
					id: "a",
					job: job.id,
					event: "Created",
					created: q.created,
					body: "Coating",
				},
			];
		if (path === "showroom/quotes")
			json = {
				history: [],
				quotes: [q],
				settings: { via: ["Email"], template: "" },
				consent: [],
			};
		if (path === "showroom") {
			writes.push(req.postDataJSON());
			json = { ok: true };
		}
		return r.fulfill({ json });
	});
	const button = (name) => page.getByRole("button", { name, exact: true });
	for (const [key, selector] of Object.entries({
		jobs: ".workRow",
		billing: ".ledgerTools",
		customers: ".scrollTable",
		employees: ".scrollTable",
		quotes: ".opsCard",
		settings: ".opsCard",
		inbox: ".opsCard",
		tasks: ".opsCard",
		referrals: ".opsTable",
	})) {
		await page.goto("/admin?section=" + key);
		await page
			.locator(".workspaceBody " + selector)
			.first()
			.waitFor();
		for (const width of widths) {
			await page.setViewportSize({ width, height: width < 600 ? 740 : 900 });
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - innerWidth,
			);
			if (overflow > 1)
				errors.push(key + " " + width + " overflow " + overflow);
			if (process.argv.includes("--capture") && width === 375)
				await page.screenshot({ path: "/tmp/" + engine + key + "mobile.png" });
			if (key === "inbox") {
				const bell = page.locator(".noticeBell");
				await bell.evaluate((el) => {
					el.open = true;
				});
				const layout = await bell
					.locator(".opsCard")
					.first()
					.evaluate((el) => [
						el.clientWidth,
						el.scrollWidth,
						el.getBoundingClientRect().x,
						getComputedStyle(el).whiteSpace,
					]);
				if (layout[1] > layout[0] + 2 || layout[2] < 0)
					errors.push("bell " + width + " " + JSON.stringify(layout));
				if (width === 375 && process.argv.includes("--capture"))
					await page.screenshot({ path: "/tmp/" + engine + "bell.png" });
				await bell.evaluate((el) => {
					el.open = false;
				});
			}
			if (process.argv.includes("--capture") && width === 1366)
				await page.screenshot({ path: "/tmp/" + engine + key + ".png" });
		}
		if (key === "customers" || key === "employees") {
			await page.setViewportSize({ width: 320, height: 740 });
			const table = page.locator(".scrollTable");
			await expect(table).toHaveAttribute("data-compact", "true");
			await button("All columns").click();
			await expect(table).toHaveAttribute("data-compact", "false");
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBeLessThanOrEqual(320);
			await button("Compact view").click();
			await expect(table).toHaveAttribute("data-compact", "true");
			await page.setViewportSize({ width: 2560, height: 900 });
		}
		if (key === "jobs") {
			await page.locator(".finishJob summary").click();
			await expect(button("Complete job")).toBeVisible();
		}
		if (key === "billing") {
			await page.locator(".invoiceQueue > summary").click();
			await expect(button("Assign workers")).toBeVisible();
		}
		if (key === "quotes") {
			const input = page.getByLabel("Search quotations");
			await input.fill("Missing");
			await expect(page.getByText("No matching quotations.")).toBeVisible();
			await input.clear();
		}
		console.log(key, errors);
	}
	for (const width of [320, 390, 768, 1366, 1920]) {
		await page.setViewportSize({ width, height: 900 });
		for (const [key, title] of Object.entries({
			referrals: "Referral management",
			tasks: "Workshop tasks",
			settings: "Notification settings",
			inbox: "Notifications",
			quotes: "Quotations",
		})) {
			await page.goto("/admin?section=" + key);
			await expect(
				page.getByRole("heading", { name: title, exact: true }),
			).toBeVisible();
			if (key === "referrals") {
				await button("Manage").click();
				await page.getByLabel("Eligible amount ₹").fill("1000");
				await page.getByLabel("Commission %").fill("5");
				await expect(page.getByText("₹50.00", { exact: true })).toBeVisible();
				await button("Save decision").click();
			}
			if (key === "tasks") await expect(button("Save task")).toBeVisible();
			if (key === "settings")
				await expect(button("Save settings").first()).toBeVisible();
			if (key === "quotes")
				await expect(button("Download quotation PDF")).toBeVisible();
			if (key === "inbox")
				await expect(button("Mark all as read")).toBeVisible();
			const size = await page.evaluate(
				() => document.documentElement.scrollWidth,
			);
			expect(size, key + " at " + width).toBeLessThanOrEqual(width);
		}
		console.log("Admin", width, "passed");
	}
	await page.goto("/admin?section=configure");
	await page.locator(".model").first().click();
	await button("Add Apex alloy wheel").click();
	await button("Order for customer").click();
	await page
		.locator(".orderForCustomer select")
		.first()
		.selectOption(customer.id);
	const order = page.locator(".orderForCustomer");
	const topInOrder = () =>
		order.evaluate(
			(el) =>
				el.querySelector("select").getBoundingClientRect().top -
				el.getBoundingClientRect().top,
		);
	const settle = () =>
		page.evaluate(async () => {
			await new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			);
			await Promise.allSettled(
				document
					.getAnimations()
					.filter((a) => a.effect.getTiming().iterations === 1)
					.map((a) => a.finished),
			);
		});
	await settle();
	const customerTop = await topInOrder();
	await page.getByLabel("Referred customer").check();
	await order.locator("summary").click();
	await expect(order.getByText("Generate without notification")).toBeVisible();
	await settle();
	expect(Math.abs((await topInOrder()) - customerTop)).toBeLessThan(6);
	await button("Add referral partner").click();
	for (const width of [320, 390, 768, 1146, 1366, 1920]) {
		await page.setViewportSize({ width, height: 900 });
		await settle();
		expect(
			await order.evaluate((el) => el.scrollWidth - el.clientWidth),
			"Order at " + width,
		).toBeLessThanOrEqual(1);
		if (width >= 1146) {
			for (const row of [".orderMain", ".partnerFields > .showOps"]) {
				const difference = await order
					.locator(row)
					.evaluate((el) =>
						Math.abs(
							el.querySelector("select").getBoundingClientRect().bottom -
								el.querySelector(":scope > button").getBoundingClientRect()
									.bottom,
						),
					);
				expect(difference, row + " alignment at " + width).toBeLessThan(2);
			}
		}
	}
	await order
		.getByRole("button", { name: "Cancel", exact: true })
		.first()
		.click();

	await page
		.getByRole("combobox", { name: "Referral partner" })
		.selectOption(partner.id);
	page.once("dialog", (dialog) => dialog.accept());
	await button("Place work order").click();
	await expect.poll(() => writes.at(-1)?.action).toBe("attach");
	async function checkRole() {
		for (const width of widths) {
			await page.setViewportSize({ width, height: width < 600 ? 740 : 900 });
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth - innerWidth,
				),
				role + " " + width,
			).toBeLessThanOrEqual(1);
		}
	}
	role = "Technician";
	await page.goto("/staff?section=tasks");
	await expect(button("Save task")).toBeVisible();
	await checkRole();
	await button("Save task").click();
	await expect.poll(() => writes.at(-1)?.action).toBe("task");
	role = "Customer";
	await page.goto("/customer?quote=" + q.id);
	await expect(button("Download quotation PDF")).toBeVisible();
	await expect(page.locator(".noticeBell")).toHaveCount(0);
	await checkRole();
	expect(errors).toEqual([]);
	console.log("All roles passed");
} finally {
	await browser.close();
}
