import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import worker from "./pages/_worker.js";
const baseURL =
	process.argv[3] === "monster"
		? "https://monsterthecarworld.pages.dev"
		: "https://carstudio-360.pages.dev";
const dir = process.argv[2];
assert(dir?.includes(".local/pages-"));
const missing = new Set(),
	dynamic = new Set();
const env = {
	ORIGIN_KEY: "x".repeat(64),
	ORIGIN_URL: "https://offline.invalid",
	ASSETS: {
		async fetch(req) {
			const path = new URL(req.url).pathname;
			try {
				const data = await readFile(dir + path);
				return new Response(data, {
					headers: {
						"Content-Type":
							{
								".js": "application/javascript",
								".css": "text/css",
								".json": "application/json",
								".webp": "image/webp",
								".png": "image/png",
								".mp4": "video/mp4",
								".mp3": "audio/mpeg",
							}[extname(path)] || "application/octet-stream",
					},
				});
			} catch {
				missing.add(path);
				return new Response(null, { status: 404 });
			}
		},
	},
};
const b = await chromium.launch({ channel: "chrome" });
try {
	globalThis.fetch = async (target) => {
		dynamic.add(target.pathname);
		throw Error("Offline");
	};
	const p = await b.newPage({
		baseURL,
		viewport: { width: 1440, height: 900 },
	});
	p.setDefaultTimeout(7000);
	p.on("pageerror", (e) => console.log("ERROR", e.message.slice(0, 100)));
	p.on("console", (e) => {
		if (e.type() === "error" && !e.text().includes("resource"))
			console.log("console", e.text().slice(0, 120));
	});
	await p.route("**/*", async (route) => {
		const r = route.request();
		if (!r.url().startsWith(baseURL + "/")) return route.abort();
		const response = await worker.fetch(
			new Request(r.url(), { method: r.method(), headers: r.headers() }),
			env,
		);
		await route.fulfill({
			status: response.status,
			headers: Object.fromEntries(response.headers),
			body: Buffer.from(await response.arrayBuffer()),
		});
	});
	for (const path of [
		"/",
		"/about",
		"/gallery",
		"/contact",
		"/reviews",
		"/showroom",
		"/demo",
	]) {
		const r = await p.goto(path, { waitUntil: "domcontentloaded" });
		assert.equal(r.headers()["x-showroom-edge"], "guest");
		const title = {
			"/": "After dark",
			"/about": "About Us",
			"/gallery": "Sample vehicle collection",
			"/contact": "Sample contact details",
			"/reviews": "Customer stories",
			"/showroom": "Choose your car",
			"/demo": "Catalogue",
		}[path];
		await expect(p.locator("body")).toContainText(new RegExp(title, "i"), {
			useInnerText: true,
		});
		console.log(path, "rendered");
	}
	await p.goto("/");
	await p.locator('#homeMenu a[href="/about"]').click();
	await p.waitForURL("**/about");
	await p.waitForTimeout(750);
	console.log(
		"Nav:",
		(await p.locator("body").innerText()).replaceAll("\n", " ").slice(0, 115),
	);
	await p.locator('#homeMenu a[href="/showroom"]').click();
	await p.waitForURL("**/showroom");
	await p.waitForTimeout(800);
	await p.locator(".model").filter({ hasText: "Scorpio-N" }).click();
	await p.getByRole("button", { name: "Add Apex alloy wheel" }).click();
	assert.equal(await p.locator(".estimate h2").textContent(), "₹14,500");
	await p.setViewportSize({ width: 390, height: 844 });
	await p.goto("/");
	await p.locator('.studyBar a[href="/showroom"]').waitFor();
	assert.equal(
		await p.evaluate(() => document.documentElement.scrollWidth),
		390,
	);
	assert.equal(missing.size, 0);
	assert(
		[...dynamic].every((path) =>
			[
				"/customer",
				"/staff",
				"/api/v1/branding",
				"/api/v1/cms/public",
				"/api/v1/reviews/public",
				"/api/v1/reviews/home",
			].includes(path),
		),
	);
	console.log("Offline configurator and mobile check passed");
} finally {
	console.log("missing", Array.from(missing), "dynamic", Array.from(dynamic));
	await b.close();
}
