import { z } from "zod";
export const kinds = [
	"vehicle",
	"company",
	"model",
	"category",
	"sku",
	"service",
	"package",
	"fit",
	"rate",
] as const;
export type Kind = (typeof kinds)[number];
export const names: Record<Kind, string> = {
	vehicle: "Vehicles",
	company: "Companies",
	model: "Car models",
	category: "Categories",
	sku: "Products",
	service: "Services",
	package: "Packages",
	fit: "Fitment",
	rate: "Vehicle rates",
};
export type Row = {
	kind: Kind;
	id: string;
	data: Record<string, string>;
	version: number;
	archived: boolean;
	quantity: string | null;
	pending: string | null;
	requested: string | null;
	own: boolean;
};
export const units = [
	"piece",
	"pair",
	"set",
	"bottle",
	"roll",
	"metre",
	"square foot",
	"litre",
	"millilitre",
];
export const decimal = /^(0|[1-9]\d{0,11})(\.\d{1,3})?$/;
export const price = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;
type Field = {
	label: string;
	optional?: boolean;
	choices?: string[];
	target?: Kind[];
	pattern?: RegExp;
};
const money = { label: "Price (₹)", pattern: price };
const category = { label: "Category", target: ["category"] as Kind[] };
const optional = (label: string) => ({ label, optional: true });
const basics = { code: { label: "Unique code" }, name: { label: "Name" } };
const commercial = {
	...basics,
	parent: category,
	price: money,
	warranty: optional("Warranty terms"),
	tax: optional("Tax classification"),
	image: optional("Image reference"),
};
export const fields: Record<Kind, Record<string, Field>> = {
	company: { ...basics },
	model: { ...basics, make: { label: "Company" } },
	vehicle: {
		...basics,
		make: { label: "Manufacturer" },
		model: { label: "Model" },
		generation: { label: "Generation" },
		year: { label: "Year", pattern: /^(19|20)\d\d$/ },
		variant: { label: "Variant" },
		colour: { label: "Paint" },
		engine: optional("Engine"),
		fuel: optional("Fuel"),
		transmission: optional("Transmission"),
		drive: optional("Drivetrain"),
		seats: optional("Seats"),
		doors: optional("Doors"),
		body: optional("Body style"),
		notes: optional("Details"),
		interior: optional("Interior"),
		spec: optional("Technical fit code"),
		angles: optional("View angles"),
		image: optional("Image reference"),
	},
	category: {
		...basics,
		parent: { ...category, label: "Parent category", optional: true },
	},
	sku: {
		...commercial,
		tags: optional("Accessory tags"),
		fitMode: { ...optional("Vehicle matching"), choices: ["Tagged", "Rules"] },
		description: optional("Description"),
		product: { label: "Product family" },
		brand: { label: "Brand" },
		variant: { label: "Variant" },
		barcode: optional("Barcode"),
		unit: { label: "Base unit", choices: units },
		minimum: { label: "Low stock threshold", pattern: decimal },
		installation: { label: "Installation (₹)", pattern: price },
		supplier: optional("Supplier reference"),
	},
	service: { ...commercial, scope: { label: "Work included" } },
	package: {
		...commercial,
		components: { label: "Item codes (comma separated, one each)" },
	},
	fit: {
		vehicle: { label: "Exact vehicle", target: ["vehicle"], optional: true },
		parent: { label: "Item", target: ["sku", "service"] },
		decision: { label: "Decision", choices: ["Allow", "Deny"] },
		make: optional("Manufacturer"),
		model: optional("Model"),
		generation: optional("Generation"),
		variant: optional("Variant"),
		from: { ...optional("From year"), pattern: /^(19|20)\d\d$/ },
		to: { ...optional("Through year"), pattern: /^(19|20)\d\d$/ },
		spec: optional("Required technical fit code"),
		condition: optional("Installation condition"),
		evidence: { label: "Evidence / reason" },
	},
	rate: {
		parent: { label: "Service", target: ["service"] },
		vehicle: { label: "Vehicle", target: ["vehicle"] },
		price: money,
	},
};
export const command = z.discriminatedUnion("action", [
	z.strictObject({
		action: z.literal("save"),
		kind: z.enum(kinds),
		id: z.uuid().optional(),
		version: z.int().positive().optional(),
		data: z.record(z.string(), z.string().max(250)),
	}),
	z.strictObject({
		action: z.literal("archive"),
		id: z.uuid(),
		version: z.int().positive(),
	}),
	z.strictObject({
		action: z.literal("review"),
		id: z.uuid(),
		version: z.int().positive(),
		request: z.uuid(),
		approve: z.boolean(),
	}),
	z.strictObject({
		action: z.literal("open"),
		id: z.uuid(),
		version: z.int().positive(),
		quantity: z.string().regex(decimal),
	}),
]);
export function whole(unit: string, amount: string) {
	return (
		!units.slice(0, 5).includes(unit) ||
		!amount.includes(".") ||
		/^\d+\.0+$/.test(amount)
	);
}
export function validate(kind: Kind, input: Row["data"]) {
	const data: Row["data"] = {};
	const schema = fields[kind];
	if (Object.keys(input).some((key) => !Object.hasOwn(schema, key))) return;
	for (const [key, f] of Object.entries(schema)) {
		const v = input[key]?.trim() ?? "";
		if (!v && f.optional) continue;
		if (
			!v ||
			(f.pattern && !f.pattern.test(v)) ||
			(f.choices && !f.choices.includes(v)) ||
			(f.target && !z.uuid().safeParse(v).success)
		)
			return;
		data[key] = v;
	}
	if (data.code && !/^[\w.-]{1,50}$/.test(data.code)) return;
	if (data.from && data.to && data.from > data.to) return;
	if (kind === "sku" && !whole(data.unit, data.minimum)) return;
	return data;
}
export const codes = (d: Row["data"]) =>
	d.components?.split(",").map((s) => s.trim().toLowerCase()) ?? [];

export const vehicleIdentity = [
	"make",
	"model",
	"year",
	"generation",
	"variant",
	"colour",
	"spec",
	"interior",
	"engine",
	"fuel",
	"transmission",
	"drive",
	"seats",
	"doors",
	"body",
];
