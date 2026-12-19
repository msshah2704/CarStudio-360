import type { Row, Kind } from "../../../../packages/validation/catalogue";
function row(
	kind: Kind,
	id: string,
	data: Row["data"],
	quantity: string | null = null,
): Row {
	return {
		kind,
		id,
		data,
		quantity,
		pending: null,
		requested: null,
		own: false,
		archived: false,
		version: 1,
	};
}
const item = {
	brand: "Studio",
	variant: "Standard",
	minimum: "2",
	installation: "0",
	parent: "parts",
};
export const samples = [
	row("vehicle", "sport", {
		code: "V01",
		name: "Aster Sport",
		make: "Aster",
		model: "Sport",
		generation: "I",
		variant: "GT",
		colour: "Pearl",
		year: "2025",
	}),
	row("vehicle", "tour", {
		code: "V02",
		name: "Aster Tour",
		make: "Aster",
		model: "Tour",
		generation: "II",
		variant: "LX",
		colour: "Midnight",
		year: "2026",
	}),
	row("category", "parts", { code: "C01", name: "Accessories" }),
	row("category", "care", { code: "C02", name: "Detailing" }),
	row(
		"sku",
		"mats",
		{
			...item,
			code: "MAT",
			name: "All-weather mats",
			product: "Floor mats",
			unit: "set",
			price: "2499",
		},
		"8",
	),
	row(
		"sku",
		"wing",
		{
			...item,
			code: "WING",
			name: "Sport rear spoiler",
			product: "Spoilers",
			unit: "piece",
			price: "8500",
			installation: "500",
		},
		"2",
	),
	row(
		"sku",
		"camera",
		{
			...item,
			code: "CAM",
			name: "Dual dash camera",
			product: "Cameras",
			unit: "set",
			price: "6999",
		},
		"0",
	),
	row("service", "polish", {
		code: "POL",
		name: "Paint correction",
		scope: "Wash and polish",
		parent: "care",
		price: "3500",
	}),
	row("package", "kit", {
		code: "KIT",
		name: "Road trip kit",
		components: "MAT,CAM",
		parent: "parts",
		price: "8999",
	}),
	row("fit", "rule", {
		parent: "wing",
		decision: "Allow",
		model: "Sport",
		evidence: "Sample Sport mounting points",
	}),
	row("fit", "deny", {
		parent: "wing",
		decision: "Deny",
		model: "Tour",
		evidence: "Different tailgate",
	}),
	row("rate", "rate", { parent: "polish", vehicle: "tour", price: "4200" }),
];
export function preview(vehicle: string) {
	const fit: Record<
		string,
		{ price: string; status: string; reasons: string[] }
	> = {};
	for (const r of samples) {
		if (!vehicle || !r.data.price || r.kind === "rate") continue;
		fit[r.id] = {
			price: r.id === "polish" && vehicle === "tour" ? "4200" : r.data.price,
			status: r.id === "wing" && vehicle === "tour" ? "Excluded" : "Compatible",
			reasons: [],
		};
	}
	return { rows: samples, fit };
}
