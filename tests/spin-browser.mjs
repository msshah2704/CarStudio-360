import { chromium, expect } from "@playwright/test";
import { demoCars } from "../apps/web/app/demo/garage.ts";
const browser = await chromium.launch({ channel: "chrome" });
const models = [
	...demoCars.filter((_, i) => i % 2 === 0),
	...["Altroz", "Baleno"].map((model, i) => ({
		...demoCars[0],
		id: model,
		model,
		make: i ? "Maruti Suzuki" : "Tata",
	})),
];
const url = process.argv[2] ?? "http://localhost:3000/";
try {
	for (const role of ["staff", "customer"]) {
		const page = await browser.newPage({
			viewport:
				role === "staff"
					? { width: 1366, height: 900 }
					: { width: 390, height: 844 },
		});
		page.setDefaultTimeout(7000);
		page.on("pageerror", (e) => console.log(e.message));
		const second = await page.evaluate(() => {
			const c = document.createElement("canvas");
			c.width = c.height = 100;
			const ctx = c.getContext("2d");
			ctx.fillStyle = "#ffa532";
			ctx.fillRect(0, 0, 100, 100);
			ctx.fillStyle = "#333";
			ctx.fillRect(35, 0, 30, 100);
			return c.toDataURL("image/jpeg");
		});
		const extras = [
			["Apex alloy wheel", "wheel"],
			["Alternate alloy wheel", "rim"],
			["LED headlights", "led"],
			["Alternate headlights", second],
			["Colour PPF", "ppf"],
		].map(([name, image], i) => ({
			id: "test" + i,
			name,
			image,
			price: "25",
			installation: "0",
			kind: "sku",
			category: "Exterior",
		}));
		await page.route("**/api/v1/me", (r) =>
			r.fulfill({
				json: {
					role: role === "customer" ? "Customer" : "Sales",
					name: "Preview",
					permissions: [],
					showroom: "Test",
				},
			}),
		);
		await page.route("**/api/v1/studio**", (r) =>
			r.fulfill({ json: r.request().url().includes("?") ? extras : models }),
		);
		await page.goto(url + (role === "customer" ? "showroom" : role));
		const button = (name) => page.getByRole("button", { name, exact: true });
		for (const { model } of models) {
			await page.locator(".model").filter({ hasText: model }).click();
			const canvas = page.locator('canvas[data-view="sheet"]');
			await canvas.waitFor({ timeout: 15000 }).catch(async (e) => {
				console.log(
					model,
					await page.locator("canvas").count(),
					await page
						.locator("body")
						.innerText()
						.then((t) => t.slice(0, 250)),
				);
				throw e;
			});
			async function frames() {
				return page.evaluate(async () => {
					const slider = document.querySelector(
							'input[aria-label="Rotate car"]',
						),
						canvas = document.querySelector("canvas");
					const result = [];
					for (let i = 0; i < 16; i++) {
						const a = Math.round(i * 22.5);
						Object.getOwnPropertyDescriptor(
							HTMLInputElement.prototype,
							"value",
						).set.call(slider, String(a));
						slider.dispatchEvent(new Event("input", { bubbles: true }));
						await new Promise((resolve) =>
							requestAnimationFrame(() => requestAnimationFrame(resolve)),
						);
						if (+canvas.dataset.angle !== a)
							throw Error("rotation failed " + a);
						const pixels = canvas
							.getContext("2d")
							.getImageData(0, 0, 1280, 720).data;
						let h = 0;
						for (let j = 0; j < pixels.length; j += 28)
							h = (Math.imul(31, h) + pixels[j]) | 0;
						result.push(h);
					}
					return result;
				});
			}
			const base = await frames();
			expect(new Set(base).size).toBe(16);
			for (const [index, part] of [
				[0, "wheel"],
				[2, "lamp"],
			]) {
				await button("Add " + extras[index].name).click();
				await page.waitForSelector("canvas[data-" + part + '="true"]');
				if (part === "lamp" && model === "Creta") {
					await button("Front").click();
					const image = () => canvas.evaluate((c) => c.toDataURL());
					const off = await image();
					const toggle = button("Headlights");
					await toggle.click();
					await expect(toggle).toHaveAttribute("aria-pressed", "true");
					await expect.poll(image).not.toBe(off);
					await canvas.screenshot({ path: "/tmp/lights-" + role + ".png" });
					const glow = page.locator("body > .headlightAmbient");
					await expect(glow).toHaveCSS("opacity", "1");
					await expect(glow).toHaveCSS("pointer-events", "none");
					await expect(glow).toHaveCSS("background-image", /radial-gradient/);
					const nav = page
						.getByRole("navigation", { name: "Main menu" })
						.getByRole("link")
						.first();
					if (await nav.isVisible()) await nav.click({ trial: true });
					await button("Enlarge car").click();
					const dialog = page.getByRole("dialog");
					await expect(dialog.locator(".headlightAmbient")).toHaveCSS(
						"opacity",
						"1",
					);
					await dialog
						.getByRole("button", { name: "Rear", exact: true })
						.click();
					await expect(dialog.locator(".headlightAmbient")).toHaveCSS(
						"opacity",
						"0",
					);
					await dialog
						.getByRole("button", { name: "Front", exact: true })
						.click();
					await button("Close preview").click();
					await toggle.click();
					await expect(glow).toHaveCSS("opacity", "0");
					await expect.poll(image).toBe(off);
				}
				const one = await frames();
				await button("Add " + extras[index + 1].name).click();
				const two = await frames();
				const changed = one
					.map((x, i) => (x !== two[i] ? i : -1))
					.filter((i) => i >= 0);
				expect(changed).toEqual(
					part === "wheel"
						? [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14]
						: [0, 1, 2, 3, 13, 14, 15],
				);
				await button("Remove one " + extras[index + 1].name).click();
			}
			await button("Add Colour PPF").click();
			const rose = await frames();
			await page
				.locator(".spinTools select")
				.selectOption({ label: "Emerald" });
			const green = await frames();
			expect(green.every((v, i) => v !== rose[i])).toBe(true);
			await button("Side").click();
			await canvas.screenshot({
				path: "/tmp/spin-" + role + "-" + model + ".png",
			});
			console.log(role, model, "PASS");
			await button("All models").click();
		}
		await page.close();
	}
} finally {
	await browser.close();
}
