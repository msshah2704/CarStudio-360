import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome" });
try {
	for (const width of [390, 768, 1366]) {
		const page = await browser.newPage({ viewport: { width, height: 850 } });
		page.setDefaultTimeout(4500);
		page.on("pageerror", (e) => console.log(e.message));
		const people = ["Client", "Lead", "Worker A", "Worker B", "Worker C"].map(
			(name, i) => ({
				id: crypto.randomUUID(),
				name,
				active: true,
				kind: i ? "staff" : "customer",
				profile: { code: "TEST" + i, vehicles: [] },
			}),
		);
		const job = {
			kind: "job",
			id: crypto.randomUUID(),
			person: people[0].id,
			lead: people[1].id,
			assistant: "",
			share: 0,
			vehicle: "Demo",
			service: "Lighting",
			day: "2026-01-01",
			workers: [],
			teamRevision: 0,
		};
		await page.route("**/api/v1/**", (route) => {
			const req = route.request(),
				key = req.url().split("/v1/")[1];
			let json = [];
			if (key === "me")
				json = {
					role: "Administrator",
					name: "Test",
					permissions: ["accounts.manage", "workspace.read"],
				};
			if (key === "operations") {
				if (req.method() === "POST") {
					const change = req.postDataJSON();
					expect(change).toMatchObject({
						kind: "workers",
						job: job.id,
						revision: job.teamRevision,
					});
					job.workers = change.workers;
					job.teamRevision++;
				}
				json = { people, entries: [job] };
			}
			return route.fulfill({ json });
		});
		await page.goto("http://localhost:3000/admin?section=jobs");
		const click = (name) =>
			page.getByRole("button", { name, exact: true }).click();
		await click("Assign workers");
		const boxes = page.locator(".workerPicker input");
		await expect(boxes).toHaveCount(3);
		for (const box of await boxes.all()) await box.check();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
		await click("Save workers");
		await expect(page.locator(".workInfo")).toContainText(
			"Worker A, Worker B, Worker C",
		);
		await click("Manage workers");
		await boxes.first().uncheck();
		await click("Save workers");
		await expect(page.locator(".workInfo")).not.toContainText("Worker A");
		await expect(page.locator(".workInfo")).toContainText("Lead Lead");
		await page.close();
		console.log(width, "PASS");
	}
} finally {
	await browser.close();
}
