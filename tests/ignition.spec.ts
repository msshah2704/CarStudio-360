import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
for (const blocked of [true, false]) {
	test(
		"Homepage ignition on load and reload, autoplay " +
			(blocked ? "blocked" : "available"),
		async ({ page }) => {
			await page.addInitScript((deny) => {
				const play = HTMLMediaElement.prototype.play;
				let count = 0;
				HTMLMediaElement.prototype.play = function () {
					if (!this.src.includes("/study/ignition.mp3")) return play.call(this);
					const root = document.documentElement;
					root.dataset.attempts = String(++count);
					if (deny && count === 1)
						return Promise.reject(
							new DOMException("Autoplay blocked", "NotAllowedError"),
						);
					return play.call(this).then(
						() => {
							root.dataset.started = "yes";
						},
						(error) => {
							root.dataset.rejected = error.name;
							throw error;
						},
					);
				};
			}, blocked);
			const root = page.locator("html");
			await page.goto("/", { waitUntil: "domcontentloaded" });
			for (const reload of [false, true]) {
				if (reload) await page.reload({ waitUntil: "domcontentloaded" });
				await expect(root).toHaveAttribute("data-attempts", "1", {
					timeout: 12000,
				});
				if (!blocked)
					await page.waitForFunction(
						() =>
							document.documentElement.dataset.started ||
							document.documentElement.dataset.rejected,
					);
				const retry =
					blocked ||
					(await root.getAttribute("data-rejected")) === "NotAllowedError";
				if (retry) await page.touchscreen.tap(175, 300);
				await expect(root).toHaveAttribute("data-started", "yes");
				await page.touchscreen.tap(175, 300);
				await page.waitForTimeout(250);
				await expect(root).toHaveAttribute("data-attempts", retry ? "2" : "1");
			}
			await page.goto("/about");
			await page.touchscreen.tap(175, 300);
			await expect(root).not.toHaveAttribute("data-attempts", /./);
		},
	);
}
