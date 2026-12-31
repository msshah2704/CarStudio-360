import { chromium, expect } from "@playwright/test";
import { demoCars, demoExtras } from "../apps/web/app/demo/garage.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage();
	page.setDefaultTimeout(7000);
	const lines = [
		{
			name: "Machined alloy wheels",
			category: "Alloy wheels",
			quantity: 4,
			price: "12500",
			tax: "0",
		},
		{
			name: "Paint protection film · Rose violet",
			category: "Protection",
			quantity: 1,
			price: "45000.25",
			tax: "0",
			warranty: "5 years",
		},
	];
	const document = {
		kind: "invoice",
		number: "INV-TEST-001",
		snapshot: {
			name: "Example Customer",
			code: "TEST",
			showroom: "Example Studio",
		},
		vehicle: "Example Hatch S · 2026 · White",
		day: "2026-12-20",
		taxType: "Non-GST",
		lines,
	};
	const payments = [];
	let staff = false;
	let brand = { version: 0 },
		admin = true;
	await page.route("**/api/v1/**", (r) => {
		const url = new URL(r.request().url());
		if (url.pathname.endsWith("/cms/public")) return r.fulfill({ json: [] });
		if (url.pathname.endsWith("/branding")) {
			if (r.request().method() === "POST")
				brand = { ...r.request().postDataJSON(), version: brand.version + 1 };
			return r.fulfill({ json: brand });
		}
		if (admin)
			return r.fulfill({
				json: url.pathname.endsWith("/me")
					? {
							name: "Sample",
							role: "Admin",
							permissions: ["accounts.manage", "workspace.read"],
						}
					: [],
			});
		const json = url.pathname.endsWith("/me")
			? {
					name: "Sample",
					role: staff ? "Inventory" : "Customer",
					permissions: ["workspace.read", "products.read"],
				}
			: url.pathname.endsWith("/invoices")
				? [{ id: "i", document, payments }]
				: url.search
					? demoExtras
					: demoCars;
		return r.fulfill({ json });
	});
	await page.goto("http://localhost:3000/admin?section=branding");
	await page.getByLabel("Brand name").fill("Example Motors");
	const logo = await page.evaluate(() => {
		const canvas = window.document.createElement("canvas");
		canvas.width = 100;
		canvas.height = 100;
		const g = canvas.getContext("2d");
		g.fillStyle = "#58dacf";
		g.beginPath();
		g.arc(50, 50, 46, 0, Math.PI * 2);
		g.fill();
		g.clearRect(37, 37, 26, 26);
		return canvas.toDataURL().split(",")[1];
	});
	await page.getByLabel("Logo", { exact: true }).setInputFiles({
		name: "demo.png",
		mimeType: "image/png",
		buffer: Buffer.from(logo, "base64"),
	});
	await expect(page.locator(".ops img")).toBeVisible();
	await page.getByRole("button", { name: "Save branding" }).click();
	await expect(page.getByText("Branding saved.")).toBeVisible();
	await expect(page.locator("header strong").first()).toHaveText(
		"Example Motors",
	);
	await page.reload();
	await expect(page.getByLabel("Brand name")).toHaveValue("Example Motors");
	await page.screenshot({ path: "/tmp/branding-settings.png" });
	await page.setViewportSize({ width: 390, height: 850 });
	await page.screenshot({ path: "/tmp/branding-mobile.png", fullPage: true });
	expect(
		await page.evaluate(() => window.document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(390);
	await page.setViewportSize({ width: 1280, height: 800 });
	admin = false;
	await page.goto("http://localhost:3000/customer");
	await expect(page.locator("header strong img")).toBeVisible();
	await expect(page).toHaveTitle(/Example Motors/);
	await page
		.getByText(/Billing & invoices/)
		.first()
		.click();
	await expect(page.locator(".workRow")).toContainText("Unpaid");
	async function download(label, file) {
		const waiting = page.waitForEvent("download");
		await page.getByRole("button", { name: label, exact: true }).click();
		await (await waiting).saveAs("/tmp/" + file + ".pdf");
	}
	await download("Download PDF", "bill-example");
	for (const amount of ["5000", "90000.25"]) {
		payments.push({
			kind: "payment",
			reference: "i",
			amount,
			method: "UPI",
			day: document.day,
		});
		await page.evaluate(() => window.dispatchEvent(new Event("focus")));
		await expect(page.locator(".workRow")).toContainText(
			amount === "5000" ? "Partially paid" : "Paid · Received ₹95,000.25",
		);
	}
	document.lines = Array.from({ length: 44 }, (_, i) => ({
		...lines[i % 2],
		name:
			"Long product description with extended installation and fitting details " +
			i,
	}));
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(page.locator(".workRow")).toContainText("details 43");
	await download("Download PDF", "bill-long");
	await page.goto("http://localhost:3000/showroom");
	await page.locator(".model").first().click();
	await page.getByRole("button", { name: "Add Apex alloy wheel" }).click();
	await download("Download configuration PDF", "configuration-example");
	staff = true;
	for (const path of ["staff", "showroom", "about", "gallery", "contact"]) {
		await page.goto("http://localhost:3000/" + path);
		await expect(page.locator("header strong").first()).toHaveText(
			"Example Motors",
		);
		await expect(page.locator("header strong img")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Branding", exact: true }),
		).toHaveCount(0);
	}
	admin = true;
	await page.goto("http://localhost:3000/admin?section=branding");
	await page.getByRole("button", { name: "Restore defaults" }).click();
	await page.getByRole("button", { name: "Save branding" }).click();
	await expect(page.getByText("Branding saved.")).toBeVisible();
	await expect(page.locator("header strong img")).toHaveCount(0);
	expect(brand.name).toBe("MonsterTheCarWorld");
	console.log("Branding, customer status and three downloads passed");
} finally {
	await browser.close();
}
