import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("showroom, password-only portals and staff product view", async ({
	page,
}) => {
	await page.goto("/showroom");
	await expect(page.locator(".model")).toHaveCount(6);
	await page.locator(".model").filter({ hasText: "Scorpio-N" }).click();
	await page.getByRole("button", { name: "Add Apex alloy wheel" }).click();
	await expect(page.locator(".estimate h2")).toHaveText("₹14,500");
	await page.getByRole("button", { name: "Add one Apex alloy wheel" }).click();
	await expect(page.locator(".estimate h2")).toHaveText("₹29,000");
	await page.getByRole("button", { name: "Thar", exact: true }).click();
	await expect(page.locator(".estimate h2")).toHaveText("₹0");
	await expect(page.getByText("Contour floor mats")).toHaveCount(0);
	await page.setViewportSize({ width: 360, height: 810 });
	for (const role of ["admin", "staff"]) {
		await page.goto(role === "admin" ? "/admin" : "/staff?create=1");
		await expect(page).toHaveURL(`/${role}`);
		await expect(page.locator("form input")).toHaveCount(2);
		await expect(page.getByLabel("Email address")).toBeVisible();
		await expect(page.getByLabel("Password")).toBeVisible();
		expect(
			await page.evaluate(() => document.body.scrollWidth),
		).toBeLessThanOrEqual(360);
	}

	const email = "sales@north.example";
	await page.getByLabel("Email address").fill(email);
	await page
		.getByLabel("Password")
		.fill(JSON.parse(readFileSync(".env.seed", "utf8"))[email].password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(
		page.getByRole("heading", { name: "Vehicle Configurator" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Inventory", exact: true }).click();
	await expect(page.getByText("Product inventory")).toBeVisible();
	await expect(page.getByText("Edit product")).toHaveCount(0);
	await expect(page.getByText("Edit price")).toHaveCount(0);
	await page.getByRole("button", { name: "Invite customer" }).click();
	await expect(page.getByText("Generate customer code")).toBeVisible();
	await expect(page.getByText("Create staff account")).toHaveCount(0);
	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});
test("registration directs users to issued codes and keeps sign-in URL in sync", async ({
	page,
}) => {
	const role = "customer";
	await page.goto(`/${role}?create=1`);
	await page.getByLabel("Full name").fill("Example");
	await page.getByLabel("Email address").fill("visitor@example.org");
	await page.locator("[name=code]").fill("chosen-by-user");
	await page.locator("[name=password]").fill(crypto.randomUUID());
	await page.getByRole("button", { name: "Create account" }).click();
	await expect(page.locator("form").getByRole("alert")).toContainText(
		"24-character invitation code",
	);
	await page.getByRole("button", { name: /Already registered/ }).click();
	await expect(page).toHaveURL(`/${role}`);
	await page.reload();
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("main menu follows the session role across showroom and portal pages", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 810 });
	let role = "Owner";
	await page.route("**/api/v1/**", async (route) => {
		const path = new URL(route.request().url()).pathname.split("/").pop();
		const permissions =
			role === "Owner"
				? ["accounts.manage", "catalogue.read", "catalogue.write", "price.edit"]
				: role === "Customer"
					? ["products.read"]
					: ["catalogue.read"];
		const data =
			path === "me"
				? { role, name: "Example", showroom: "Studio", permissions }
				: path === "owner"
					? { available: false }
					: path === "catalogue"
						? { rows: [] }
						: path === "studio"
							? []
							: {};
		await route.fulfill({ json: data });
	});
	const links = page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("link");
	const menu = async (names: string[]) => {
		await expect(links).toHaveText(names);
		expect(
			await page.evaluate(() => document.body.scrollWidth),
		).toBeLessThanOrEqual(360);
	};
	const admin = ["Showroom", "Customer", "Staff", "Admin"];
	await page.goto("/admin");
	await menu(admin);
	await links.filter({ hasText: "Staff" }).click();
	await expect(page).toHaveURL("/staff");
	await menu(admin);
	await expect(page.getByRole("button", { name: "Vehicles" })).toHaveCount(0);
	role = "Inventory";
	await page.goto("/admin");
	await expect(page).toHaveURL("/staff");
	await menu(["Customer", "Showroom"]);
	await links.filter({ hasText: "Customer" }).click();
	await expect(page).toHaveURL("/customer");
	await menu(["Customer", "Showroom"]);
	await expect(page.getByRole("button", { name: "Inventory" })).toHaveCount(0);
	role = "Customer";
	await page.goto("/staff");
	await expect(page).toHaveURL("/customer");
	const customer = ["Showroom", "About Us", "Contact Us", "Gallery"];
	await menu(customer);
	for (const title of customer) {
		await links.filter({ hasText: title }).click();
		await expect(
			page.getByRole("heading", {
				name: title === "Showroom" ? "Vehicle Configurator" : title,
				exact: true,
			}),
		).toBeVisible();
		await menu(customer);
	}
	await expect(page.locator(".models .photo")).toHaveCount(6);
});
