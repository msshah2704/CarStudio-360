import { codes, type Row } from "../../packages/validation/catalogue";
export function resolveFit(rows: Row[], vehicle: Row) {
	const v = vehicle.data;
	const active = rows.filter((r) => !r.archived);
	const decisions: Record<
		string,
		{ status: string; price: string; reasons: string[] }
	> = {};
	const byCode = new Map<string, string>();
	for (const item of active) {
		if (item.kind !== "service" && item.kind !== "sku") continue;
		byCode.set(item.data.code.toLowerCase(), item.id);
		const rules = active
			.filter((r) => r.kind === "fit" && r.data.parent === item.id)
			.map((r) => r.data)
			.filter(
				(d) =>
					(!d.vehicle || d.vehicle === vehicle.id) &&
					["make", "model", "generation", "variant"].every(
						(k) => !d[k] || d[k].toLowerCase() === v[k].toLowerCase(),
					) &&
					(!d.from || d.from <= v.year) &&
					(!d.to || d.to >= v.year) &&
					(!d.spec || !v.spec || d.spec === v.spec),
			);
		const untagged =
			item.data.fitMode === "Tagged" &&
			!rules.some(
				(d) =>
					d.vehicle === vehicle.id &&
					d.evidence === "Studio selection" &&
					d.decision === "Allow" &&
					!d.condition,
			);
		const status =
			untagged || rules.some((d) => d.decision === "Deny")
				? "Excluded"
				: !rules.length || rules.some((d) => d.condition || (d.spec && !v.spec))
					? "Review"
					: "Compatible";
		const rate = active.find(
			(r) =>
				r.kind === "rate" &&
				r.data.parent === item.id &&
				r.data.vehicle === vehicle.id,
		);
		decisions[item.id] = {
			status,
			price: rate?.data.price ?? item.data.price,
			reasons: rules.map((d) =>
				[d.evidence, d.condition].filter(Boolean).join(" · "),
			),
		};
	}
	for (const pack of active.filter((r) => r.kind === "package")) {
		const states = codes(pack.data).map(
			(code) => decisions[byCode.get(code) ?? ""]?.status,
		);
		decisions[pack.id] = {
			price: pack.data.price,
			status: states.includes("Excluded")
				? "Excluded"
				: states.every((s) => s === "Compatible")
					? "Compatible"
					: "Review",
			reasons: [],
		};
	}
	return decisions;
}
