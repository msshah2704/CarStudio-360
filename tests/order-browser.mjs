import { chromium, expect } from "@playwright/test";
import { demoCars, demoExtras } from "../apps/web/app/demo/garage.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
	for (const canOrder of [false, true]) {
		const page = await browser.newPage({
			viewport: { width: 390, height: 844 },
		});
		page.setDefaultTimeout(8000);
		const customer = {
			id: crypto.randomUUID(),
			name: "Example customer",
			code: "TEST",
		};
		await page.route("**/api/v1/me", (r) =>
			r.fulfill({
				json: {
					name: "Example",
					role: "Inventory",
					permissions: ["workspace.read"],
					canOrder,
				},
			}),
		);
		await page.route("**/api/v1/studio**", (r) =>
			r.fulfill({
				json: r.request().url().includes("?") ? demoExtras : demoCars,
			}),
		);
		await page.route("**/api/v1/staff/order-customers", (r) =>
			r.fulfill({ json: [customer] }),
		);
		const requests = [];
		await page.route("**/api/v1/staff/orders", (r) => {
			requests.push(r.request().postDataJSON());
			return r.fulfill({ json: { id: crypto.randomUUID() } });
		});
		await page.goto("http://localhost:3000/staff");
		await page.locator(".model").first().click();
		const button = (name) => page.getByRole("button", { name, exact: true });
		await button("Add Apex alloy wheel").click();
		await expect(page.locator(".estimate h2")).toHaveText("₹14,500");
		const open = button("Order for customer");
		if (!canOrder) await expect(open).toHaveCount(0);
		else {
			await open.click();
			await expect(button("Place work order")).toBeDisabled();
			await page.locator(".orderForCustomer select").selectOption(customer.id);
			page.once("dialog", (d) => d.dismiss());
			await button("Place work order").click();
			expect(requests).toHaveLength(0);
			page.once("dialog", (d) => d.accept());
			await button("Place work order").click();
			await expect(page.locator(".estimate")).toContainText(
				"Billing is pending",
			);
			expect(requests).toEqual([
				{
					person: customer.id,
					vehicle: expect.stringContaining("Scorpio-N"),
					items: [{ name: "Apex alloy wheel", quantity: 1 }],
				},
			]);
		}
		console.log(
			canOrder ? "Delegated staff confirmed order" : "Regular staff hidden",
		);
		await page.close();
	}
} finally {
	await browser.close();
}
