import { expect, test } from "@playwright/test";

for (const role of ["Customer", "Technician", "Administrator"]) {
	test(
		"Inbox preferences and private content for " + role,
		async ({ page }) => {
			const customer = role === "Customer";
			let registered = true;
			await page.route("**/api/v1/**", (route) => {
				const r = route.request(),
					path = new URL(r.url()).pathname;
				if (path.endsWith("/me"))
					return route.fulfill({
						json: {
							name: "Test",
							showroom: "Studio",
							role,
							permissions: role === "Administrator" ? ["accounts.manage"] : [],
							features: ["notifications", "free-alerts"],
						},
					});
				if (path.endsWith("/inbox"))
					return route.fulfill({
						json: [
							{
								id: "sample",
								event: "Completed",
								body: "Service is complete",
								created: new Date().toISOString(),
								seen: false,
								job: "job",
							},
						],
					});
				if (path.endsWith("/destinations"))
					return route.fulfill({
						json: {
							registered,
							push: true,
						},
					});
				if (path.endsWith("/showroom") && r.method() === "POST") {
					const body = r.postDataJSON();
					expect(body).toEqual({ action: "notifyPush", token: null });
					registered = false;
				}
				return route.fulfill({ json: {} });
			});
			await page.goto((customer ? "/customer" : "/staff") + "?section=inbox");
			if (!customer) {
				const off = page.getByRole("button", {
					name: "Turn off on this device",
				});
				await off.click({ timeout: 8000 });
				await expect(off).toHaveCount(0);
			}
			await expect(page.getByText("Turn on email alerts")).toHaveCount(0);
			if (customer) await expect(page.getByText(/View job/)).toHaveCount(0);
			for (const width of [320, 768, 1440]) {
				await page.setViewportSize({ width, height: 850 });
				await expect(
					page.getByText("Service is complete").last(),
				).toBeVisible();
				await page.screenshot({
					path: test.info().outputPath(role + width + ".png"),
					fullPage: true,
				});
				expect(
					await page.evaluate(() => document.documentElement.scrollWidth),
				).toBeLessThanOrEqual(width);
			}
		},
	);
}
test("install assets and notification worker are accessible without a session", async ({
	request,
}) => {
	const manifest = await request.get("/manifest.webmanifest");
	expect(manifest.ok()).toBeTruthy();
	for (const icon of (await manifest.json()).icons) {
		const image = await request.get(icon.src);
		expect(image.headers()["content-type"]).toContain("image/png");
	}
	const script = await request.get("/alerts-sw.js");
	expect(script.headers()["content-type"]).toContain("javascript");
});
test("admin can choose device-only assignment alerts", async ({ page }) => {
	const policy = {
		assignmentPush: false,
		assignmentEmail: false,
		completionEmail: false,
		accountEmail: false,
	};
	let saved: unknown;
	await page.route("**/api/v1/**", (route) => {
		const r = route.request(),
			path = new URL(r.url()).pathname;
		if (path.endsWith("/me"))
			return route.fulfill({
				json: {
					name: "Studio",
					role: "Administrator",
					showroom: "Test",
					features: ["notifications", "free-alerts"],
					permissions: ["accounts.manage"],
				},
			});
		if (path.endsWith("/settings"))
			return route.fulfill({ json: { policy, settings: [], deliveries: [] } });
		if (path.endsWith("/showroom") && r.method() === "POST")
			saved = r.postDataJSON();
		return route.fulfill({ json: path.endsWith("/inbox") ? [] : {} });
	});
	await page.goto("/staff?section=settings");
	await page
		.getByLabel("Device alerts for assigned work")
		.check({ timeout: 8000 });
	await page.getByRole("button", { name: "Save delivery options" }).click();
	await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
	expect(saved).toEqual({
		action: "deliveryPolicy",
		policy: { ...policy, assignmentPush: true },
	});
	for (const width of [320, 768, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await page.screenshot({
			path: test.info().outputPath("settings" + width + ".png"),
		});
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	}
});

test("mobile staff can identify their account and distinguish Safari setup from the competition inbox", async ({
	browser,
	baseURL,
}) => {
	const p = await browser.newPage({
		baseURL,
		viewport: { width: 369, height: 800 },
		userAgent:
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
	});
	let competition = false;
	await p.route("**/api/v1/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path.endsWith("/me"))
			return route.fulfill({
				json: {
					name: "Test Technician",
					role: "Technician",
					showroom: "Test showroom",
					permissions: [],
					features: ["notifications", "free-alerts"],
					competition,
				},
			});
		if (path.endsWith("/branding"))
			return route.fulfill({ json: { version: 0 } });
		if (path.endsWith("/destinations"))
			return route.fulfill({
				json: { push: true, registered: false, publicKey: "test" },
			});
		return route.fulfill({ json: path.endsWith("/inbox") ? [] : {} });
	});
	await p.goto("/staff?section=inbox");
	await expect(p.locator(".portalHeader .staffIdentity b")).toHaveText(
		"Test Technician",
	);
	await expect(p.locator(".portalHeader .staffIdentity")).toBeVisible();
	await expect(p.locator(".portalHeader .studioBrand img")).toBeVisible();
	await expect(p.getByText(/Tap Share/)).toBeVisible();
	await expect(p.getByText("Enable on this device")).toHaveCount(0);
	expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
		369,
	);
	competition = true;
	await p.reload();
	await expect(p.getByText(/Competition account/)).toBeVisible();
	await expect(p.getByLabel("Device alerts")).toHaveCount(0);
	await p.close();
});
