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
