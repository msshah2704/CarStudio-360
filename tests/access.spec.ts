import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { TOTP } from "otpauth";
const people = JSON.parse(readFileSync(".env.seed", "utf8"));
const headers = { origin: "http://localhost:3000", "x-studio": "1" };
test("staff session, responsive layout and revocation", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 760 });
	await page.goto("/staff/access");
	const email = "sales@north.example";
	await page.getByLabel("Work email").fill(email);
	await page.getByLabel("Password").fill(people[email].password);
	await page.getByRole("button", { name: "Continue" }).click();
	await expect(page.getByRole("heading")).toHaveText("North Sales");
	expect(
		await page.evaluate(() => document.body.scrollWidth),
	).toBeLessThanOrEqual(360);
	expect((await page.request.get("/api/team")).status()).toBe(403);
	const cookie = (await page.context().cookies()).find(
		(c) => c.name === "studio",
	);
	expect(cookie?.httpOnly).toBeTruthy();
	await page.getByText("Open catalogue").click();
	await expect(page.getByRole("status")).toContainText("records");
	await expect(page.getByText("Add record")).toHaveCount(0);
	expect(
		(
			await page.request.post("/api/catalogue", {
				headers,
				data: {
					action: "save",
					kind: "category",
					data: { code: "DENIED", name: "Forbidden" },
				},
			})
		).status(),
	).toBe(403);
	await page.getByText("Staff portal").click();
	await page.getByText("Sign out").click();
	await expect(page.getByRole("heading")).toHaveText("Sign in");
	expect(
		(
			await page.request.get("/api/me", {
				headers: { cookie: `studio=${cookie?.value}` },
			})
		).status(),
	).toBe(401);
});
test("MFA, CSRF, replay and branch isolation", async ({ page }) => {
	const request = page.request;
	const email = "owner@north.example";
	const { password, secret } = people[email];
	const data = { email, password };
	const path = "/api/auth/login";
	expect((await request.post(path, { data })).status()).toBe(403);
	expect((await request.post(path, { data, headers })).status()).toBe(401);
	const otp = new TOTP({ secret }).generate();
	const options = { headers, data: { ...data, otp } };
	expect((await request.post(path, options)).status()).toBe(201);
	expect((await request.post(path, options)).status()).toBe(401);
	await page.goto("/staff/access");
	await page.getByText("Open catalogue").click();
	await page.getByText("Products", { exact: true }).click();
	await page.getByText("Add record").click();
	await expect(page.getByLabel("Base unit")).toBeVisible();
	const team = await (await request.get("/api/team?branch=South")).json();
	expect(
		team.filter((p: { name: string }) => p.name.startsWith("North ")),
	).toHaveLength(8);
	for (const person of team) expect(person.name).not.toMatch(/^South /);
	expect((await request.get("/api/audit")).status()).toBe(200);
});

test("inventory fallback preserves catalogue and navigation", async ({
	page,
}) => {
	const email = "sales@south.example";
	await page.request.post("/api/auth/login", {
		headers,
		data: { email, password: people[email].password },
	});
	await page.route("**/api/v1/inventory*", (route) =>
		route.fulfill({ status: 503, json: { code: "SERVICE_UNAVAILABLE" } }),
	);
	await page.goto("/staff/access");
	await page.getByText("Open catalogue").click();
	await expect(
		page.getByRole("alert").filter({ hasText: "Stock unknown" }),
	).toContainText("Stock unknown");
	await expect(page.getByRole("status")).toContainText("records");
	await page.unroute("**/api/v1/inventory*");
	const recovered = page.waitForResponse(
		(r) => r.url().includes("/api/v1/inventory") && r.ok(),
	);
	await page.getByRole("button", { name: "Retry inventory" }).click();
	await recovered;
	await expect(
		page.getByRole("alert").filter({ hasText: "Stock unknown" }),
	).toHaveCount(0);
	await page.getByText("Staff portal").click();
	await expect(page.getByRole("heading")).toHaveText("South Sales");
});
test("guest catalogue is read-only and independent of staff APIs", async ({
	page,
}) => {
	const calls: string[] = [];
	page.on("request", (req) => {
		if (new URL(req.url()).pathname.startsWith("/api/")) calls.push(req.url());
	});
	await page.goto("/demo");
	await expect(
		page.getByRole("heading", { name: "Sport rear spoiler" }),
	).toBeVisible();
	await expect(page.getByText("Add record")).toHaveCount(0);
	await page.getByLabel("Check vehicle fit").selectOption("tour");
	await expect(page.getByText("Excluded")).toBeVisible();
	await page.getByRole("button", { name: "Services", exact: true }).click();
	await expect(page.getByText("₹4200", { exact: false })).toBeVisible();
	expect(calls.filter((url) => !url.endsWith("/branding"))).toEqual([]);
	expect(
		(await page.context().cookies()).some((c) => c.name === "studio"),
	).toBe(false);
	await page.getByText("Exit demo").click();
	await expect(
		page.getByRole("link", { name: "Explore showroom" }),
	).toBeVisible();
});
