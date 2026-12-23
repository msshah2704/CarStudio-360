import { submission } from "../apps/identity/dist/apps/identity/reviews.js";
import { chromium, expect, firefox, webkit } from "@playwright/test";
const browser = await (process.argv[2] === "webkit"
	? webkit.launch()
	: process.argv[2] === "firefox"
		? firefox.launch()
		: chromium.launch({ channel: "chrome" }));
const page = await browser.newPage({ baseURL: "http://localhost:3000" });
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let photo = "";
let role = "Customer",
	saved = false,
	placement = "private",
	outage = false;
const job = {
	invoice: crypto.randomUUID(),
	number: "INV-20261221-ABCDE123-4567",
	service:
		"Alloy wheels × 4, Ceramic coating × 1, Paint protection film · Rose violet × 1",
	day: "2026-01-01",
	jobDay: "2026-01-01",
	job: "example",
	customer: "Example",
	vehicle: "Example GT",
	staff: "Sample",
	total: "500",
	created: "2026-01-02",
};
const review = {
	...job,
	id: "r",
	rating: 4,
	description: "Smooth finish",
	attachments: 3,
	name: "Example driver",
};
await page.route("**/api/v1/**", async (route) => {
	const req = route.request(),
		key = req.url().split("/v1/")[1];
	let json = [];
	if (key === "me")
		json = {
			name: "Example",
			role,
			permissions:
				role === "Administrator"
					? ["accounts.manage", "workspace.read"]
					: ["workspace.read"],
		};
	if (key === "customer/details")
		json = {
			name: "Example",
			email: "example@example.org",
			vehicles: [{ registration: "TEST" }],
		};
	if (key === "reviews/media")
		json = ["Before", "After", "Photo"].map((kind) => ({ kind, data: photo }));
	if (key === "reviews") {
		if (outage) return route.fulfill({ status: 503, json: {} });
		if (req.method() === "POST") {
			const data = req.postDataJSON();
			saved =
				data.rating === 4 &&
				data.invoice === job.invoice &&
				submission.safeParse(data).success &&
				data.media[0].kind === "Before";
			json = { ok: true };
		} else json = [saved ? { ...review, placement } : job];
	}
	if (key === "reviews/placement") {
		placement = req.postDataJSON().placement;
		json = { ok: true };
	}
	if (key === "reviews/home" || key === "reviews/public")
		json =
			placement === "both"
				? [
						{
							name: "Display",
							description: review.description,
							id: "r",
							rating: 4,
							service: job.service,
						},
					]
				: [];
	await route.fulfill({ json });
});
async function widths(label) {
	for (const width of [320, 375, 768, 1024, 1280, 1440, 1920, 2560]) {
		await page.setViewportSize({ width, height: 900 });
		const extra = await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		);
		if (["form", "admin", "staff"].includes(label)) {
			const fit = await page
				.locator(".reviewList .reviewCard")
				.first()
				.evaluate(
					(card) =>
						Math.abs(
							card.getBoundingClientRect().width -
								card.parentElement.getBoundingClientRect().width,
						) < 2 && card.scrollWidth <= card.clientWidth + 1,
				);
			if (!fit) errors.push([label, width, "card width"]);
		}
		if (extra > 0) errors.push([label, width, extra]);
	}
}
const click = (name) => page.getByRole("button", { name, exact: true }).click();
try {
	await page.goto("/customer");
	await expect(page.getByText("TEST", { exact: false }).first()).toBeVisible();
	await widths("details");
	await click("Reviews & feedback");
	await page.getByText("Rate this job").click();
	await click("2 stars");
	await expect(page.getByText(/Internal feedback/)).toBeVisible();
	await click("4 stars");
	await page.getByLabel("Your experience").fill(review.description);
	await page.getByText("Add photos or video").click();
	const jpg = await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		return canvas.toDataURL("image/jpeg").split(",")[1];
	});
	await page.getByLabel("Before", { exact: true }).setInputFiles({
		name: "before.jpg",
		mimeType: "image/jpeg",
		buffer: Buffer.from(jpg, "base64"),
	});
	photo = jpg;
	await widths("form");
	await click("Submit review");
	await expect(page.getByText("Smooth finish")).toBeVisible();
	outage = true;
	await click("Billing & invoices");
	await expect(page.getByText("No invoices yet.")).toBeVisible();
	await click("Reviews & feedback");
	await expect(page.getByText(/Reviews unavailable/)).toBeVisible();
	await click("Billing & invoices");
	await expect(page.getByText("No invoices yet.")).toBeVisible();
	outage = false;
	await page.goto("/showroom");
	await expect(page.getByText("Vehicle Configurator")).toBeVisible();
	await expect(page.getByText(/My invoices/)).toHaveCount(0);
	role = "Administrator";
	await page.goto("/admin?section=reviews");
	await expect(page.getByText("Smooth finish")).toBeVisible();
	await click("View media");
	await expect(page.locator(".reviewMedia figure")).toHaveCount(3);
	await widths("admin");
	await page.setViewportSize({ width: 375, height: 850 });
	await click("Filter reviews");
	await page.getByRole("combobox", { name: "Rating" }).selectOption("2");
	await expect(page.getByText("No matching reviews yet.")).toBeVisible();
	await click("Clear filters");
	await click("Hide filters");
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.getByLabel("Public visibility").selectOption("both");
	await click("Approve and publish");
	await expect(page.getByText(/Published review/)).toBeVisible();
	role = "Sales";
	await page.goto("/staff?section=reviews");
	await expect(page.getByText("Smooth finish")).toBeVisible();
	await widths("staff");
	for (const path of ["/", "/reviews"]) {
		await page.goto(path);
		await expect(page.getByText("Smooth finish")).toBeVisible();
		await widths(path);
	}
	console.log(errors);
	expect(errors).toEqual([]);
} finally {
	await browser.close();
}
