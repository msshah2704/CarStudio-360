import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium, expect } from "@playwright/test";

// Use the production statement on isolated temp tables only.
const query = readFileSync("apps/identity/operations.ts", "utf8")
	.split("function staffCustomers")[1]
	.split("`")[1]
	.replaceAll("identity_service.", "pg_temp.");
const customerQuery = readFileSync("apps/identity/main.ts", "utf8")
	.split('@Get("customer/invoices")')[1]
	.split("`")[1]
	.replaceAll("identity_service.", "pg_temp.");
const visits = (staff, statement = query) =>
	JSON.parse(
		execFileSync(
			"docker",
			[
				"compose",
				"exec",
				"-T",
				"postgres",
				"psql",
				"-XqAt",
				"-v",
				"ON_ERROR_STOP=1",
				"-U",
				"studio",
				"-d",
				"studio",
			],
			{
				encoding: "utf8",
				input: `
begin;
create temp table customer(org text, branch text, id text,name text);
create temp table record(org text,branch text,id text,kind text,person text,reference text,day date,data jsonb,created timestamp default now());
insert into customer values('org','north','guest','Example Guest');
insert into record(org,branch,id,kind,person,reference,day,data) values
('org','north','first','job','guest',null,'2026-12-01','{"lead":"A","service":"PPF","vehicle":"SUV"}'),
('org','north','second','job','guest',null,'2026-12-15','{"lead":"B","assistant":"C","service":"Seat covers","vehicle":"SUV"}'),
('org','north','inv1','invoice','guest','first','2026-12-01','{"number":"I-1","total":"80000.00","lines":[{"name":"PPF"}]}'),
('org','north','inv2','invoice','guest','second','2026-12-15','{"number":"I-2","total":"20000.00","lines":[{"name":"Seat covers"}]}'),
('org','north','p1','payment','guest','inv1','2026-12-02','{"amount":"80000.00"}'),
('org','north','p2','payment','guest','inv2','2026-12-16','{"amount":"100.25"}'),
('org','north','p3','payment','guest','inv2','2026-12-17','{"amount":"200.50"}'),
('org','south','p4','payment','guest','inv2','2026-12-17','{"amount":"500"}'),
('org','north','other','invoice','otherGuest',null,'2026-12-01','{"number":"Hidden"}'),
('org','south','south','invoice','guest',null,'2026-12-01','{"number":"Hidden"}'),
('other','north','foreign','invoice','guest',null,'2026-12-01','{"number":"Hidden"}'),
('org','north','inv3','invoice','guest',null,'2026-12-16','{"number":"Unassigned","total":"10.00"}'),
('org','north','third','job','guest',null,'2026-12-17','{"lead":"D","service":"Audio"}'),
('org','north','fourth','job','guest',null,'2026-12-18','{"lead":"D","service":"Camera"}');
prepare report(text,text,text) as select coalesce(json_agg(v),'[]') from (${statement}) v;
execute report('org','north','${staff}');
rollback;`,
			},
		),
	);
const own = visits("guest", customerQuery);
expect(own.map((b) => b.id)).toEqual(["inv3", "inv2", "inv1"]);
expect(own[1].payments.map((p) => p.amount).sort()).toEqual([
	"100.25",
	"200.50",
]);
expect(visits("unknown", customerQuery)).toEqual([]);
const a = visits("A"),
	b = visits("B");
expect(a[0].received).toBe("80000.00");
expect(b[0].received).toBe("300.75");
expect(a.map((v) => v.total)).toEqual(["80000.00"]);
expect(b.map((v) => v.total)).toEqual(["20000.00"]);
expect(visits("C").map((v) => v.responsibility)).toEqual(["Assistant"]);
expect(visits("D").map((v) => v.number)).toEqual([null, null]);
expect(visits("E")).toEqual([]);
console.log("Scoped job and invoice queries passed");
const browser = await chromium.launch({ channel: "chrome" });
try {
	for (const [rows, width, expected, hidden] of [
		[a, 390, "₹80,000", "Seat covers"],
		[b, 1280, "₹20,000", "PPF"],
		[[{ ...b[0], received: "0" }], 920, "Unpaid", "PPF"],
		[visits("D"), 768, "Not billed yet", "PPF"],
	]) {
		const page = await browser.newPage({ viewport: { width, height: 844 } });
		page.setDefaultTimeout(8000);
		await page.route("**/api/v1/me", (r) =>
			r.fulfill({
				json: {
					name: "Example",
					role: "Sales",
					permissions: ["workspace.read"],
				},
			}),
		);
		await page.route("**/api/v1/studio", (r) => r.fulfill({ json: [] }));
		await page.route("**/api/v1/staff/customers", (r) =>
			r.fulfill({ json: rows }),
		);
		await page.goto("http://localhost:3000/staff");
		await page.getByRole("button", { name: "Customers", exact: true }).click();
		await page.reload();
		await expect(page.locator(".visits summary")).toHaveCount(1);
		await page.locator(".visits summary").click();
		await expect(page.locator(".visits article")).toHaveCount(rows.length);
		await expect(page.locator(".visits")).toContainText(expected);
		await expect(page.locator(".visits")).not.toContainText(hidden);
		if (width === 390)
			await expect(page.locator(".visits article")).toContainText(
				"Paid · Received ₹80,000.00 · Outstanding ₹0.00",
			);
		if (width === 1280)
			await expect(page.locator(".visits article")).toContainText(
				"Partially paid · Received ₹300.75 · Outstanding ₹19,699.25",
			);
		await page.getByLabel("Search my customers").fill("Missing");
		await expect(page.locator(".visits")).toContainText("No matching visits");
		console.log(width, "passed");
		await page.close();
	}
} finally {
	await browser.close();
}
