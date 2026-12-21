import { it, expect } from "vitest";
import { quote, estimates } from "../apps/web/app/order-values";
import type { Workspace } from "../packages/validation/operations";
it("prices complete compatible descriptions with installation and exact paise", () => {
	const product = { name: "Film, PPF", price: "10.13", installation: "0.04" };
	expect(quote("Film, PPF · Blue × 3", [product])).toBe("30.51");
	expect(quote("Film, PPF × 1, Missing × 1", [product])).toBeUndefined();
	expect(quote("Film, PPF × 1", [product, product])).toBeUndefined();
});
it("splits unbilled work exactly and excludes linked jobs even outside invoice date range", () => {
	const job = {
		kind: "job" as const,
		day: "2026-12-31",
		id: "j",
		lead: "lead",
		assistant: "helper",
		share: 25,
		person: "customer",
		estimate: "10.03",
		vehicle: "Example",
		service: "Film",
		notes: "",
	};
	const w: Workspace = {
		people: [],
		entries: [job, { ...job, id: "k", estimate: undefined }],
	};
	expect(estimates(w, "lead")).toEqual({ amount: 753n, missing: 1 });
	expect(estimates(w, "helper").amount).toBe(250n);
	expect(estimates(w, "customer").amount).toBe(1003n);
	expect(estimates(w, "other").amount).toBe(0n);
	expect(estimates(w, "", "2027-01-01").amount).toBe(0n);
	w.entries.push({
		kind: "invoice",
		reference: "j",
		day: "2027-01-01",
	} as Workspace["entries"][number]);
	expect(estimates(w, "", "", "2026-12-31").amount).toBe(0n);
});
