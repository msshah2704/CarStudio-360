import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({
	channel: "chrome",
	args: ["--enable-unsafe-swiftshader"],
});
try {
	for (const width of [1440, 820, 390, 320]) {
		const page = await browser.newPage({
			baseURL: "http://localhost:3000",
			viewport: { width, height: 860 },
			reducedMotion: width === 320 ? "reduce" : "no-preference",
		});
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		const check = async (name) => {
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBeLessThanOrEqual(width);
			await page.screenshot({ path: "/tmp/" + name + width + ".png" });
		};
		if (width === 320)
			await page.route("**/generated/wheel.js", (route) => route.abort());
		await page.goto("/");
		await expect(page.getByLabel(/concept finish/i)).toHaveCount(0);
		await expect(page.locator('.studyBar a[href="/showroom"]')).toBeVisible();
		await page.waitForTimeout(1050);
		await check("cover");
		const stage = page.locator(".rimStage");
		await stage.scrollIntoViewIfNeeded();
		if (width !== 320) {
			await expect(stage.locator("canvas")).toBeVisible();
			await page.getByText("Bronze", { exact: true }).click();
			await stage.press("ArrowRight");
			const box = await stage.boundingBox();
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, {
				steps: 6,
			});
			await page.mouse.up();
		}
		await check("rim");
		await page.getByText("Customize my car", { exact: false }).click();
		await page.locator(".model").first().click();
		await page.locator(".extra .add button").first().click();
		await page.evaluate(() => window.scrollTo(0, 0));
		await check("studio");
		await page.getByLabel("Enlarge car").click();
		const popup = page.locator("dialog");
		await popup.getByText("Compare original").click();
		await popup.getByLabel("Original percentage").press("ArrowRight");
		await expect(popup.locator("canvas")).toHaveCount(2);
		await check("expanded");
		await popup.locator(".returnBuild").click();
		await expect(popup).toHaveCount(0);
		await expect(page.getByLabel("Original percentage")).toHaveValue("51");
		await expect(page.locator(".extra.chosen")).toHaveCount(1);
		expect(errors).toEqual([]);
		await page.close();
		console.log(width, "PASS");
	}
} finally {
	await browser.close();
}
