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
	await page.getByRole("button", { name: /Change vehicle/i }).click();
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

	let sessionReads = 0;
	page.on("request", (request) => {
		if (new URL(request.url()).pathname === "/api/v1/me") sessionReads++;
	});
	const email = "sales@north.example";
	await page.getByLabel("Email address").fill(email);
	await page
		.getByLabel("Password")
		.fill(JSON.parse(readFileSync(".env.seed", "utf8"))[email].password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(
		page.getByRole("heading", { name: "Vehicle Configurator" }),
	).toBeVisible();
	expect(sessionReads).toBe(0);
	await page.getByRole("button", { name: "Dashboard menu" }).click();
	await page.getByRole("button", { name: "Inventory", exact: true }).click();
	await expect(page.getByText("Product inventory")).toBeVisible();
	await expect(page.getByText("Edit product")).toHaveCount(0);
	await expect(page.getByText("Edit price")).toHaveCount(0);
	await page.getByRole("button", { name: "Dashboard menu" }).click();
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

test("public header stays consistent across customer pages", async ({
	page,
}) => {
	await page.route("**/api/v1/**", (route) =>
		route.request().url().endsWith("/me")
			? route.fulfill({ status: 401, json: {} })
			: route.fulfill({ json: [] }),
	);
	await page.setViewportSize({ width: 1728, height: 940 });
	const nav = page.getByRole("navigation", { name: "Main menu" });
	const account = page.locator(".homeAccount");
	let initial: Awaited<ReturnType<typeof nav.boundingBox>> = null;
	for (const path of [
		"/",
		"/about",
		"/showroom",
		"/gallery",
		"/reviews",
		"/contact",
		"/customer",
	]) {
		await page.goto(path);
		await expect(account.getByRole("link")).toHaveText(["Sign in", "Sign up"]);
		await expect(
			nav.locator(":scope > a:visible, :scope > details > summary"),
		).toHaveText([
			"Home",
			"About",
			"Showroom",
			"Gallery",
			"Reviews",
			"More",
			"Contact us",
		]);
		if (path !== "/customer")
			await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
				"href",
				path,
			);
		const box = await nav.boundingBox();
		initial ??= box;
		expect(box).toEqual(initial);
		await nav.locator("summary").click();
		await expect(nav.getByRole("link", { name: "Services" })).toHaveAttribute(
			"href",
			"/#services",
		);
		await expect(nav.getByRole("link", { name: "Blog" })).toHaveAttribute(
			"href",
			"/#blog",
		);
		await nav.locator("summary").press("Escape");
		for (const [width, height] of [
			[320, 720],
			[667, 375],
			[768, 1024],
			[1024, 768],
			[1280, 800],
			[1440, 900],
			[1920, 1080],
			[2560, 1440],
		]) {
			await page.setViewportSize({ width, height });
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
				path,
			).toBeLessThanOrEqual(width);
		}
		await page.setViewportSize({ width: 1728, height: 940 });
	}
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
						: path === "studio" ||
								path === "customers" ||
								path === "public" ||
								path === "reviews" ||
								path === "invoices"
							? []
							: {};
		await route.fulfill({ json: data });
	});
	const links = page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("link");
	async function checkWidth() {
		for (const width of [320, 375, 768, 1024, 1280, 1440, 360]) {
			await page.setViewportSize({ width, height: 810 });
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBeLessThanOrEqual(width);
		}
	}
	const menu = async (names: string[], portal = true) => {
		await checkWidth();
		const toggle = page.getByRole("button", { name: "Site menu", exact: true });
		if (portal) {
			await expect(page.locator("#portalMenu a").first()).toBeAttached();
			await expect(toggle).toBeVisible();
			if ((await toggle.getAttribute("aria-expanded")) === "false")
				await toggle.click();
		}
		await expect(links).toHaveText(names);
		expect(
			await page.evaluate(() => document.body.scrollWidth),
		).toBeLessThanOrEqual(360);
	};
	const customer = [
		"Home",
		"Showroom",
		"About Us",
		"Contact Us",
		"Gallery",
		"Reviews",
	];
	const admin = [...customer, "Customer", "Staff", "Admin"];
	async function checkHome(target: string) {
		await page.goto("/");
		await expect(page.locator(".homeAccount a")).toHaveAttribute(
			"href",
			target,
		);
		await checkWidth();
		await expect(page.locator(".homeAccount")).not.toContainText(
			/Sign in|Sign up/i,
		);
	}
	await checkHome("/admin");
	await page.goto("/admin");
	await menu(admin);
	await links.first().press("Escape");
	const toggle = page.getByRole("button", { name: "Site menu", exact: true });
	await expect(toggle).toBeFocused();
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await toggle.click();
	await links.filter({ hasText: "Staff" }).click();
	await expect(page).toHaveURL("/staff");
	await menu(admin);
	await expect(
		page.getByRole("heading", { name: "Staff", exact: true }),
	).toBeVisible();
	role = "Inventory";
	await checkHome("/staff");
	await page.goto("/admin");
	await expect(page).toHaveURL("/staff");
	await menu([...customer, "Staff"]);
	await page.getByRole("button", { name: "Dashboard menu" }).click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Customers", exact: true })
		.click();
	await expect(page).toHaveURL("/staff?section=myCustomers");
	await expect(
		page.getByRole("heading", { name: "My customers" }),
	).toBeVisible();
	await page.goto("/customer");
	await menu([...customer, "Staff"]);
	await expect(page.getByRole("button", { name: "Inventory" })).toHaveCount(0);
	role = "Customer";
	await checkHome("/customer");
	await page.goto("/staff");
	await expect(page).toHaveURL("/customer");
	await menu(customer);
	for (const title of customer.slice(1)) {
		const path = "/" + title.split(" ")[0].toLowerCase();
		await page.locator(`header nav a[href="${path}"]`).click();
		await expect(page).toHaveURL(path);
		await page.getByRole("button", { name: "Menu", exact: true }).click();
		await expect(
			page.getByRole("heading", {
				name: title === "Showroom" ? "Choose your car." : title,
				exact: true,
			}),
		).toBeVisible();
		await menu(
			["Home", "About", "Showroom", "Gallery", "Reviews", "Contact us"],
			false,
		);
		await expect(
			page.locator('header nav [aria-current="page"]'),
		).toHaveAttribute("href", path);
		if (title === "Gallery")
			await expect(page.locator(".models .photo")).toHaveCount(6);
	}
});

test("inventory has one active section and a responsive dashboard drawer", async ({
	page,
}) => {
	await page.route("**/api/v1/**", async (route) => {
		const path = new URL(route.request().url()).pathname.split("/").pop();
		const json =
			path === "me"
				? {
						role: "Owner",
						name: "QA",
						showroom: "North Studio",
						permissions: [
							"accounts.manage",
							"catalogue.read",
							"catalogue.write",
							"customers.invite",
						],
					}
				: path === "catalogue"
					? {
							rows: [
								{
									id: "lights",
									kind: "category",
									data: { name: "Headlights" },
								},
								{
									id: "led",
									kind: "sku",
									data: {
										name: "LED pair",
										parent: "lights",
										price: "2000",
										code: "LED",
									},
								},
							],
						}
					: path === "public"
						? []
						: {};
		await route.fulfill({ json });
	});
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/admin?section=products");
	await expect(
		page.locator(".workspaceRail button[aria-pressed=true]"),
	).toHaveText(["Inventory"]);
	await expect(page.locator("body")).not.toContainText(/north studio/i);
	for (const width of [932, 375, 320]) {
		await page.setViewportSize({ width, height: 810 });
		await expect(
			page.getByRole("button", { name: "Dashboard menu" }),
		).toHaveText("Inventory");
		await expect(page.locator(".stockList .tile")).toContainText("Headlights");
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	}
	await page.getByRole("button", { name: "Dashboard menu" }).click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Create staff account" })
		.click();
	await expect(
		page.getByRole("heading", { name: "Create staff account" }).first(),
	).toBeVisible();
	await page.reload();
	await expect(page.getByRole("button", { name: "Dashboard menu" })).toHaveText(
		"Create staff account",
	);
});

test("admin moves selected inventory and can delete only an empty category", async ({
	page,
}) => {
	const rows = [
		{
			id: "a",
			kind: "category",
			version: 1,
			data: { name: "Lights", code: "A" },
		},
		{
			id: "b",
			kind: "category",
			version: 1,
			data: { name: "Headlights", code: "B" },
		},
		...["LED", "Halogen"].map((name) => ({
			id: name,
			kind: "sku",
			version: 2,
			data: { name, code: name, parent: "a", price: "2000" },
		})),
	];
	let move: unknown;
	await page.route("**/api/v1/**", async (route) => {
		const path = new URL(route.request().url()).pathname.split("/").pop();
		if (path === "items") {
			move = route.request().postDataJSON();
			for (const row of rows) if ("parent" in row.data) row.data.parent = "b";
		}
		await route.fulfill({
			json:
				path === "me"
					? {
							name: "QA",
							role: "Owner",
							permissions: [
								"accounts.manage",
								"catalogue.read",
								"catalogue.write",
								"price.edit",
							],
						}
					: path === "catalogue"
						? { rows }
						: path === "public"
							? []
							: {},
		});
	});
	await page.goto("/admin?section=products");
	const category = page.getByLabel("Inventory category");
	await category.selectOption("a");
	const remove = page.getByRole("button", { name: "Delete category" });
	await expect(remove).toBeDisabled();
	await page.getByLabel("Select all (2)").check();
	await page.getByLabel("Move to category").selectOption("b");
	page.once("dialog", (d) => d.accept());
	await page.getByRole("button", { name: "Move products (2)" }).click();
	await expect(category).toHaveValue("b");
	expect(move).toEqual({
		destination: "b",
		products: [
			{ id: "LED", version: 2 },
			{ id: "Halogen", version: 2 },
		],
	});
	await expect(remove).toBeDisabled();
	await category.selectOption("a");
	await expect(remove).toBeEnabled();
});

test("360 preview responds to upgrades, rotation and removal", async ({
	page,
}) => {
	await page.goto("/showroom");
	await page.locator(".model").filter({ hasText: "Scorpio-N" }).click();
	const canvas = page.locator(".vehicleView canvas").first();
	await expect(canvas).toBeVisible();
	const pixels = () =>
		canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
	await expect(canvas).toHaveAttribute("data-view", "sheet");
	await page.evaluate(
		() =>
			new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			),
	);
	const original = await pixels();
	for (const name of [
		"Apex alloy wheel",
		"LED projector headlights",
		"Paint protection film (PPF)",
	]) {
		const before = await pixels();
		await page
			.getByRole("button", { name: `Add ${name}`, exact: true })
			.click();
		await expect.poll(async () => (await pixels()) !== before).toBe(true);
	}
	const wrapped = await pixels();
	await page.getByLabel(/PPF finish/).selectOption("Emerald");
	await expect.poll(async () => (await pixels()) !== wrapped).toBe(true);
	await page.getByRole("button", { name: "Rear", exact: true }).click();
	await expect(page.getByLabel("Rotate car")).toHaveValue("180");
	await page.getByRole("button", { name: "360°", exact: true }).click();
	for (let i = 0; i < 3; i++)
		await page.locator(".estimate .choices button").first().click();
	await expect.poll(async () => (await pixels()) === original).toBe(true);
	await expect(page.locator(".estimate h2")).toHaveText("₹0");
});

test("signed-out session responses finish before the abort deadline", async ({
	page,
}) => {
	const finished = page.waitForEvent("requestfinished", {
		predicate: (r) => new URL(r.url()).pathname === "/api/v1/me",
		timeout: 6000,
	});
	await page.goto("/staff");
	expect((await (await finished).response())?.status()).toBe(401);
	await expect(page.getByLabel("Email address")).toBeVisible();
});
