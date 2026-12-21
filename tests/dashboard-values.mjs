import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome" });
try {
	for (const admin of [true, false]) {
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		const job = {
			kind: "job",
			id: "j",
			day: "2026-12-01",
			vehicle: "Example Hatch S 2025 White",
			service: "Rim × 2, PPF · Violet × 1",
			lead: "u",
			share: 0,
			person: "c",
			notes: "",
		};
		const second = { ...job, id: "k", service: "Mat × 1" };
		const entries = [
			job,
			second,
			{ kind: "complete", reference: "j", day: job.day },
		];
		const rows = [job, second].map((j) => ({
			...j,
			customer: "c",
			name: "Example",
			total: null,
			completed: j === job,
			responsibility: "Lead",
		}));
		await page.route("**/api/v1/**", (route) => {
			const url = new URL(route.request().url());
			const name = url.pathname.split("/").at(-1);
			const json =
				name === "me"
					? {
							name: "Test",
							role: admin ? "Admin" : "Inventory",
							permissions: admin
								? ["accounts.manage", "workspace.read"]
								: ["workspace.read"],
						}
					: name === "operations"
						? {
								people: [
									{
										id: "c",
										kind: "customer",
										active: true,
										name: "Sample",
										profile: {
											code: "TEST",
											vehicles: [],
											salary: "0",
											commission: "0",
											deductions: "0",
											allowances: "0",
										},
									},
								],
								entries,
							}
						: name === "customers"
							? rows
							: name === "studio"
								? url.search
									? [
											{ name: "Rim", price: "14500", installation: "250" },
											{ name: "PPF", price: "45000", installation: "0" },
											{ name: "Mat", price: "3490", installation: "0" },
										]
									: [
											{
												id: "v",
												make: "Example",
												model: "Hatch",
												variant: "S",
												year: "2025",
												colour: "White",
											},
										]
								: [];
			return route.fulfill({ json });
		});
		await page.goto("http://localhost:3000/" + (admin ? "admin" : "staff"));
		if (!admin)
			await page
				.getByRole("button", { name: "Customers", exact: true })
				.click();
		const body = page.locator("body");
		await expect(body).toContainText("₹77,990");
		if (!admin) await page.locator(".visits summary").click();
		else await page.getByRole("button", { name: "Jobs", exact: true }).click();
		await expect(body).toContainText("₹74,500");
		await expect(body).toContainText("₹3,490");
		if (admin) {
			page.once("dialog", (d) => d.accept());
			const request = page.waitForRequest(
				(r) => r.method() === "POST" && r.url().endsWith("/operations"),
			);
			await page.getByRole("button", { name: "Complete job" }).click();
			expect((await request).postDataJSON()).toMatchObject({
				kind: "complete",
				reference: "k",
				billingLines: [{ name: "Mat", price: "3490.00", quantity: 1 }],
			});
			await expect(body).toContainText("Saved.");
			await page.getByRole("button", { name: "Billing", exact: true }).click();
			await expect(page.locator(".workRow")).toHaveCount(2);
			await page
				.getByRole("button", { name: "Create invoice" })
				.first()
				.click();
			await expect(page.getByLabel("Related job")).toHaveValue("j");
			await expect(page.getByLabel("Product or service").nth(1)).toHaveValue(
				"PPF · Violet",
			);
			await expect(body).toContainText("Total ₹74,500.00");
			await page.getByRole("button", { name: "Cancel invoice" }).click();
			await page.screenshot({ path: "/tmp/ux-billing.png" });
			entries.push({
				kind: "invoice",
				reference: "j",
				id: "bill",
				day: job.day,
				number: "TEST",
				lines: [{ quantity: 1, price: "500", tax: "5" }],
			});
			for (const [status, amount] of [
				["Unpaid", 0],
				["Partially paid", 100],
				["Paid", 405],
			]) {
				if (amount)
					entries.push({
						kind: "payment",
						reference: "bill",
						day: job.day,
						amount: String(amount),
					});
				await page
					.getByRole("button", { name: "Overview", exact: true })
					.click();
				await expect(body).toContainText("₹3,995.00");
				await page.getByRole("button", { name: "Jobs", exact: true }).click();
				await expect(body).toContainText(status + " · Received");
			}
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await page.screenshot({
			path: admin ? "/tmp/ux-jobs.png" : "/tmp/ux-staff.png",
			fullPage: true,
		});
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(390);
		console.log(admin ? "Admin passed" : "Staff passed");
		await page.close();
	}
} finally {
	await browser.close();
}
