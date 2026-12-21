import { expect, it } from "vitest";
import { resolveFit } from "../apps/api/fit";
import { validate, whole, type Row } from "../packages/validation/catalogue";
const row = (kind: Row["kind"], data: Row["data"]): Row => ({
	id: kind,
	kind,
	data,
	version: 1,
	quantity: null,
	archived: false,
	pending: null,
	requested: null,
	own: false,
});
const vehicle = row("vehicle", {
	make: "Example",
	model: "One",
	generation: "A",
	year: "2025",
	variant: "S",
});
const sku = row("sku", { price: "15.50", code: "A" });
function status(criteria: Row["data"]) {
	const rule = row("fit", {
		parent: "sku",
		decision: "Allow",
		evidence: "Test",
		...criteria,
	});
	return resolveFit([sku, rule], vehicle).sku.status;
}
it("resolves exact fit including inclusive year boundaries", () => {
	expect(
		status({
			make: "example",
			model: "One",
			generation: "A",
			variant: "S",
			from: "2025",
			to: "2025",
		}),
	).toBe("Compatible");
	expect(status({ variant: "Plus" })).toBe("Review");
	expect(status({ from: "2026" })).toBe("Review");
});
it("requires review for installation or missing specifications", () => {
	expect(status({ spec: "17-inch" })).toBe("Review");
	expect(status({ condition: "Check clearance" })).toBe("Review");
});
it("validates exact quantities and rejects malformed or injected records", () => {
	expect(whole("metre", "0.125")).toBe(true);
	expect(whole("pair", "0.5")).toBe(false);
	expect(
		validate("category", { name: "Mats", code: "MAT", org: "other" }),
	).toBeUndefined();
	expect(
		validate("rate", {
			parent: crypto.randomUUID(),
			vehicle: crypto.randomUUID(),
			price: "1.005",
		}),
	).toBeUndefined();
});
import { resolveFit as studioFit } from "../apps/catalogue/fit";
it("keeps Thar seat covers specific to tagged years and variants despite broad rules", () => {
	const car = {
		...vehicle,
		id: "new",
		data: { ...vehicle.data, model: "Thar", year: "2026" },
	};
	const part = { ...sku, data: { ...sku.data, fitMode: "Tagged" } };
	const broad = row("fit", { decision: "Allow", parent: "sku", model: "Thar" });
	const tag = row("fit", {
		decision: "Allow",
		parent: "sku",
		vehicle: "new",
		evidence: "Studio selection",
	});
	for (const resolve of [studioFit, resolveFit]) {
		const rows = [part, broad, tag];
		expect(resolve(rows, car).sku.status).toBe("Compatible");
		expect(
			resolve(rows, {
				...car,
				id: "earlier",
				data: { ...car.data, year: "2025" },
			}).sku.status,
		).toBe("Excluded");
		expect(
			resolve(rows, {
				...car,
				id: "other",
				data: { ...car.data, variant: "LX" },
			}).sku.status,
		).toBe("Excluded");
		expect(resolve([part, broad], car).sku.status).toBe("Excluded");
		expect(
			resolve([...rows, row("fit", { parent: "sku", decision: "Deny" })], car)
				.sku.status,
		).toBe("Excluded");
	}
});
import { previewCsv, vehicleCsv } from "../apps/web/app/vehicle-csv";
it("round trips company, model and variant details including multiline fields and spreadsheet escapes", () => {
	const rows = [
		row("company", { name: "Example", code: "CO" }),
		row("model", { name: "One", make: "Example", code: "MO" }),
		row("vehicle", {
			...vehicle.data,
			name: "One S",
			code: "V",
			colour: "Blue",
			notes: '=sample, "test"\nsecond line',
			image: "photo:example",
		}),
	];
	const csv = vehicleCsv(rows);
	expect(csv).toContain("'=sample");
	expect(previewCsv(csv, rows)).toEqual({
		skipped: 3,
		changes: [],
		errors: [],
	});
	const edit = previewCsv(csv.replace("second line", "updated"), rows);
	expect(edit.changes[0].data.notes).toContain("updated");
	expect(edit.changes[0].data.image).toBe("photo:example");
	expect(
		previewCsv(csv.replace("2025", "2026"), [
			...rows,
			row("fit", { vehicle: "vehicle" }),
		]).errors[0],
	).toContain("Linked");
	expect(
		previewCsv(
			csv,
			rows.map((r) => ({ ...r, version: 2 })),
		).errors,
	).toHaveLength(3);
});
it("previews mixed new rows, rejects malformed records and detects duplicates", () => {
	const csv =
		"Company,Model,Generation,Year,Variant,Colour\nExample,,,,,\nExample,One,,,,\nExample,One,B,2026,LX,Red";
	expect(previewCsv(csv, []).changes.map((r) => r.kind)).toEqual([
		"company",
		"model",
		"vehicle",
	]);
	expect(
		previewCsv(`${csv}\nExample,One,B,2026,LX,Red`, []).errors[0],
	).toContain("Duplicate");
	expect(previewCsv(csv.replace("2026", "oops"), []).errors).toHaveLength(1);
	expect(() => previewCsv('company\n"missing', [])).toThrow();
});

import {
	inventoryCsv,
	inventoryTemplate,
	previewInventory,
} from "../apps/web/app/inventory-csv";
it("round trips services and product tags and guards CSV stock changes", () => {
	const category = row("category", { name: "Protection", code: "PRO" });
	category.id = crypto.randomUUID();
	const car = {
		...vehicle,
		data: { ...vehicle.data, colour: "Black", code: "CAR1" },
	};
	const service = row("service", {
		code: "PPF",
		name: "Paint protection",
		parent: category.id,
		price: "24000",
		scope: 'Film, "clear"',
	});
	const tag = row("fit", {
		parent: service.id,
		vehicle: car.id,
		evidence: "Studio selection",
		decision: "Allow",
	});
	const rows = [category, car, service, tag];
	const csv = inventoryCsv(rows, {});
	expect(previewInventory(csv, rows, {})).toEqual({
		skipped: 1,
		changes: [],
		errors: [],
	});
	const template = inventoryTemplate(rows);
	const result = previewInventory(template, rows, {});
	expect(result.changes[0]).toMatchObject({
		compatible: [car.id],
		stock: { previous: null, quantity: "5" },
	});
	expect(
		previewInventory(template.replace("CAR1", "missing"), rows, {}).errors,
	).toHaveLength(1);
	const product = { ...sku, data: result.changes[0].data };
	const stock = { sku: { quantity: "5.000", pending: null } };
	const items = [...rows, product];
	const changed = inventoryCsv(items, stock).replace('"5.000"', '"8"');
	expect(previewInventory(changed, items, stock).changes[0].stock).toEqual({
		previous: "5.000",
		quantity: "8",
	});
	expect(
		previewInventory(changed, items, { sku: { quantity: "2", pending: null } })
			.errors,
	).toHaveLength(1);
});
