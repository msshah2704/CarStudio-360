import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { TOTP } from "otpauth";
const people = JSON.parse(readFileSync(".env.seed", "utf8"));
const headers = { origin: "http://localhost:3000", "x-studio": "1" };
test("staff session, responsive layout and revocation", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 760 });
	await page.goto("/");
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
test("MFA, CSRF, replay and branch isolation", async ({ request }) => {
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
	const team = await (await request.get("/api/team?branch=South")).json();
	expect(team).toHaveLength(8);
	for (const person of team) expect(person.name).toMatch(/^North /);
	expect((await request.get("/api/audit")).status()).toBe(200);
});
