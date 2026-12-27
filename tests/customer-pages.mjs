import { chromium, expect, firefox, webkit } from "@playwright/test";

const browser = await (process.argv[2] === "firefox"
	? firefox.launch()
	: process.argv[2] === "webkit"
		? webkit.launch()
		: chromium.launch({ channel: "chrome" }));
try {
	const page = await browser.newPage({
		baseURL: "http://localhost:3000",
		reducedMotion: "reduce",
	});
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.route("https://www.google.com/**", (route) =>
		route.fulfill({ body: "Map preview" }),
	);
	const fixtures = {
		me: {
			role: "Customer",
			name: "Example Driver",
			permissions: [],
			features: ["quotes"],
		},
		"customer/details": {
			name: "Example Driver",
			email: "driver@example.org",
			mobile: "0000000000",
			address: "Test street",
			vehicles: [
				{ registration: "DEMO", make: "Example", model: "GT", year: 2026 },
			],
		},
		"showroom/quotes": { quotes: [], consent: [], settings: {}, history: [] },
		"reviews/public": [
			{
				id: "sample",
				name: "Example Driver",
				rating: 5,
				service: "Ceramic coating",
				description: "The finish looks great in daylight.",
				created: "2026-01-01",
				attachments: 0,
			},
		],
	};
	await page.route("**/api/v1/**", (route) =>
		route.fulfill({
			json: fixtures[route.request().url().split("/v1/")[1]] ?? [],
		}),
	);
	for (const width of [1440, 820, 390, 320]) {
		await page.setViewportSize({ width, height: 860 });
		async function check(name) {
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
				name,
			).toBeLessThanOrEqual(width);
			if (process.argv[2] === undefined)
				await page.screenshot({
					path: "/tmp/collection-" + name + width + ".png",
					fullPage: true,
				});
		}
		for (const name of ["about", "contact", "gallery", "reviews", "customer"]) {
			await page.goto("/" + name);
			await page.locator("[data-collection] h1").waitFor();
			if (name === "customer") await page.locator(".accountDetails").waitFor();
			if (name === "reviews") await page.locator(".reviewCard").waitFor();
			await page.waitForLoadState("networkidle");
			await check(name);
			if (name === "gallery") {
				await page.locator(".openPhoto").first().click();
				await page.keyboard.press("ArrowRight");
				await expect(page.locator("dialog small")).toContainText("2 /");
				await page.keyboard.press("Escape");
				await expect(page.locator("dialog")).not.toBeVisible();
			}
		}
		for (const [tab, content] of [
			["Billing & invoices", "No invoices yet."],
			["Reviews & feedback", "Completed jobs with invoices will appear here."],
			["Quotations", "Quotation communication preferences"],
			["Customer details", "Registered vehicles"],
		]) {
			await page.getByRole("button", { name: tab, exact: true }).click();
			await expect(page.getByText(content, { exact: true })).toBeVisible();
			await check(tab);
		}
		expect(errors).toEqual([]);
		console.log(width, "passed");
	}
} finally {
	await browser.close();
}
