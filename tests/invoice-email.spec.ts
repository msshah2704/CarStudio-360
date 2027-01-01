import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

for (const width of [390, 1440])
	test(
		"Billing attaches the downloaded invoice at " + width + "px",
		async ({ page }, info) => {
			await page.setViewportSize({ width, height: 900 });
			const invoice = {
				id: "test-id",
				person: "test-customer",
				kind: "invoice",
				number: "INV-TEST-001",
				day: "2027-01-01",
				taxType: "Non-GST",
				vehicle: "Test vehicle",
				snapshot: { name: "Test Customer", email: "test@example.com" },
				lines: [
					{
						name: "Service",
						category: "Workshop",
						quantity: 1,
						price: "500",
						tax: "0",
						warranty: "",
					},
				],
				total: "500",
			};
			let denied = false;
			await page.addInitScript((mobile) => {
				Object.defineProperty(navigator, "canShare", { value: () => mobile });
				Object.defineProperty(navigator, "share", {
					value: async ({ files }: { files: File[] }) => {
						document.body.dataset.shared =
							files[0].name + " " + files[0].type + " " + files[0].size;
					},
				});
			}, width === 390);
			await page.route("**/api/v1/**", (route) => {
				const path = new URL(route.request().url()).pathname;
				if (path.endsWith("/operations/document")) {
					expect(route.request().postDataJSON()).toEqual({ id: invoice.id });
					return denied
						? route.fulfill({ status: 403, json: {} })
						: route.fulfill({ json: { document: invoice, entries: [] } });
				}
				if (path.endsWith("/operations"))
					return route.fulfill({ json: { people: [], entries: [invoice] } });
				if (path.endsWith("/me"))
					return route.fulfill({
						json: {
							name: "Test",
							role: "Administrator",
							permissions: ["accounts.manage", "workspace.read"],
						},
					});
				return route.fulfill({ json: [] });
			});
			await page.goto("/admin?section=billing");
			const button = (name: string) =>
				page.getByRole("button", { name, exact: true });
			const download = async (name: string) => {
				const done = page.waitForEvent("download");
				await button(name).click();
				const file = await done;
				const path = info.outputPath(file.suggestedFilename());
				await file.saveAs(path);
				return readFile(path);
			};
			const pdf = await download("Download PDF");
			expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
			await page.locator(".invoiceSummary button[aria-expanded]").click();
			denied = true;
			await button("Prepare invoice email").click();
			await expect(
				page.getByText(/Could not prepare the invoice/),
			).toBeVisible();
			await expect(button("Download email with PDF")).toHaveCount(0);
			denied = false;
			await button("Prepare invoice email").click();
			const eml = (await download("Download email with PDF")).toString();
			expect(eml).toContain(
				"To: test@example.com\r\nSubject: Invoice INV-TEST-001\r\n",
			);
			expect(eml).toContain(
				'Content-Disposition: attachment; filename="invoice-INV-TEST-001.pdf"',
			);
			const attachment = eml
				.split("Content-Transfer-Encoding: base64\r\n\r\n")[1]
				.split("\r\n--")[0];
			expect(Buffer.from(attachment, "base64").equals(pdf)).toBe(true);
			if (width === 390) {
				await button("Share PDF").click();
				await expect(page.locator("body")).toHaveAttribute(
					"data-shared",
					"invoice-INV-TEST-001.pdf application/pdf " + pdf.length,
				);
			} else await expect(button("Share PDF")).toHaveCount(0);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBe(width);
			await page
				.locator(".invoiceEmail")
				.screenshot({ path: info.outputPath("invoice.png") });
		},
	);
