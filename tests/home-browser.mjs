import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage({
		baseURL: "http://localhost:3000",
		deviceScaleFactor: 0.65,
	});
	page.setDefaultTimeout(6000);
	await page.route("https://www.google.com/maps**", (route) =>
		route.fulfill({ body: "Map preview" }),
	);
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto("/");
		await expect(page.locator(".study")).toBeVisible();
		await expect(
			page.locator('a[href^="/admin"],a[href^="/staff"]'),
		).toHaveCount(0);
		await expect(page.getByText("Sign in", { exact: true })).toHaveAttribute(
			"href",
			"/customer",
		);
		await expect(page.locator(".homeAccount a[href*=create]")).toHaveAttribute(
			"href",
			"/customer?create=1",
		);
		await page.screenshot({ path: "/tmp/studio-home-" + width + ".png" });
		if (width === 390) await page.getByLabel("Menu", { exact: true }).click();
		await page.locator("header summary").click();
		await page.getByText("Blog", { exact: true }).click();
		await page.locator("#blog summary").first().click();
		await expect(page.locator("details[open] p").first()).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	}
	await page.route("**/api/v1/cms/public", (route) =>
		route.fulfill({
			json: [
				{
					id: "contact",
					data: {
						address: "Test studio",
						coordinates: "28,77",
						email: "test@example.com",
						hours: "Test hours",
					},
				},
			],
		}),
	);
	await page.goto("/");
	await expect(page.locator("#contact iframe")).toHaveAttribute(
		"src",
		/28%2C77/,
	);
	await expect(page.locator("#contact")).toContainText("Test hours");
	await expect(page.locator("#contact")).not.toContainText(
		"Sample contact details",
	);
	await page.getByLabel("Menu", { exact: true }).click();
	await page.getByRole("link", { name: "Sign up", exact: true }).click();
	await expect(page.locator("body")).toContainText(/invite|invitation/i);
	for (const path of ["/admin", "/staff", "/customer"]) {
		await page.goto(path);
		await expect(page.locator("input[type=password]").first()).toBeVisible();
	}
	console.log("Homepage checks passed");
} finally {
	await browser.close();
}
