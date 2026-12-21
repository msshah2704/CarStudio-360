import {
	decimal,
	whole,
	validate,
	type Row,
} from "../../../packages/validation/catalogue";
import { cell, parse } from "./vehicle-csv";
const columns = [
	"category",
	"product name",
	"description",
	"price",
	"stock",
	"compatible models & variants",
	"type",
	"unit",
	"brand",
	"code",
	"version",
	"previous stock",
];
type Stock = Record<string, Pick<Row, "quantity" | "pending">>;
type Change = {
	kind: "sku" | "service";
	id?: string;
	version?: number;
	data: Row["data"];
	compatible?: string[];
	stock?: { previous: string | null; quantity: string };
};
function vehicle(r: Row) {
	const d = r.data;
	return `${d.make} ${d.model} / ${d.year} / ${d.variant} / ${d.colour} / ${d.generation} [${d.code}]`.replaceAll(
		"|",
		"/",
	);
}
function tags(rows: Row[], id: string) {
	return rows
		.filter(
			(r) =>
				!r.archived &&
				r.kind === "fit" &&
				r.data.parent === id &&
				r.data.evidence === "Studio selection" &&
				r.data.vehicle &&
				r.data.decision === "Allow" &&
				!r.data.condition,
		)
		.map((r) => r.data.vehicle);
}
function csv(lines: string[][]) {
	return (
		"\ufeff" +
		[columns, ...lines].map((line) => line.map(cell).join(",")).join("\r\n") +
		"\r\n"
	);
}
export function inventoryTemplate(rows: Row[]) {
	const car = rows.find((r) => r.kind === "vehicle" && !r.archived);
	const category =
		rows.find(
			(r) =>
				r.kind === "category" && !r.archived && r.data.name === "Headlights",
		) ?? rows.find((r) => r.kind === "category" && !r.archived);
	return csv([
		[
			category?.data.name || "Headlights",
			"Sample LED kit",
			"Pair of projector lamps",
			"8990.00",
			"5",
			car ? vehicle(car) : "",
			"product",
			"pair",
			"Sample",
			"",
			"",
			"",
		],
	]);
}
export function inventoryCsv(rows: Row[], stock: Stock) {
	const active = rows.filter((r) => !r.archived);
	const byId = new Map(active.map((r) => [r.id, r]));
	return csv(
		active
			.filter((r) => r.kind === "sku" || r.kind === "service")
			.map((r) => {
				const d = r.data,
					service = r.kind === "service",
					amount = service ? "" : (stock[r.id]?.quantity ?? "");
				const cars = tags(active, r.id)
					.map((id) => byId.get(id))
					.filter((v): v is Row => !!v)
					.map(vehicle)
					.join(" | ");
				return [
					byId.get(d.parent)?.data.name || "",
					d.name,
					d.description || d.scope || "",
					d.price,
					amount,
					cars,
					service ? "service" : "product",
					d.unit || "",
					d.brand || "",
					d.code,
					String(r.version),
					amount,
				];
			}),
	);
}
const normalize = (s: string) => s.toLowerCase().trim();
function equalQuantity(a: string, b: string) {
	return (
		a.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") ===
		b.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")
	);
}
export function previewInventory(text: string, rows: Row[], stock: Stock) {
	const [header, ...lines] = parse(text.replace(/^\ufeff/, ""));
	const keys = header?.map(normalize);
	if (
		keys?.length !== columns.length ||
		!columns.every((c) => keys.includes(c))
	)
		throw Error("Use all headers from the inventory template.");
	if (!lines.length) throw Error("Add at least one inventory row.");
	const active = rows.filter((r) => !r.archived);
	const cars = active.filter((r) => r.kind === "vehicle");
	const changes: Change[] = [],
		errors: string[] = [];
	const seen = new Set<string>();
	let skipped = 0;
	for (const [index, line] of lines.entries()) {
		try {
			if (line.length !== columns.length)
				throw Error("Check the column count.");
			const [
				category,
				name,
				description,
				price,
				quantity,
				models,
				type,
				unit,
				brand,
				code,
				version,
				previous,
			] = columns.map((c) => line[keys.indexOf(c)]);
			const group = active.find(
				(r) =>
					r.kind === "category" &&
					normalize(r.data.name) === normalize(category),
			);
			if (!group)
				throw Error(`Create category “${category}” in Inventory first.`);
			const old = code ? active.find((r) => r.data.code === code) : undefined;
			if ((code && !old) || version !== String(old?.version ?? ""))
				throw Error(
					"Use the latest code and version for edits. Leave both blank for new items.",
				);
			const kind = normalize(type) === "service" ? "service" : "sku";
			if (
				!["product", "service"].includes(normalize(type)) ||
				(old && old.kind !== kind)
			)
				throw Error("Check product or service type.");
			const key = code || normalize(name);
			if (
				seen.has(key) ||
				(!old &&
					active.some(
						(r) =>
							["sku", "service"].includes(r.kind) &&
							normalize(r.data.name) === normalize(name),
					))
			)
				throw Error("Duplicate item. Edit its exported row instead.");
			seen.add(key);
			const common = {
				...old?.data,
				code: code || `P-${crypto.randomUUID().slice(0, 12)}`,
				parent: group.id,
				name,
				price,
			};
			if (kind === "service" && (quantity || previous || brand || unit))
				throw Error("Leave stock, unit and brand blank for services.");
			if (old && unit !== (old.data.unit || ""))
				throw Error("Keep the original unit.");
			const data = validate(
				kind,
				kind === "service"
					? { ...common, scope: description }
					: {
							product: name,
							variant: "Standard",
							minimum: "0",
							installation: "0",
							...common,
							description,
							unit,
							brand: brand || "Studio",
						},
			);
			if (!data || Object.values(data).some((v) => v.length > 250))
				throw Error("Check name, description, price, unit and field lengths.");
			const change: Change = { kind, id: old?.id, version: old?.version, data };
			if (quantity) {
				if (!decimal.test(quantity) || !whole(unit, quantity))
					throw Error("Invalid stock for this unit.");
				const balance = old ? stock[old.id] : undefined;
				const actual = balance?.quantity ?? null;
				if (balance?.pending || !equalQuantity(actual ?? "", previous))
					throw Error("Stock changed or pending. Export again.");
				if (!equalQuantity(quantity, previous))
					change.stock = { previous: actual, quantity };
			}
			const ids = new Set<string>();
			for (const token of models ? models.split("|").map(normalize) : []) {
				const matches = cars.filter((r) =>
					[vehicle(r), r.data.code].some((value) => normalize(value) === token),
				);
				if (matches.length !== 1)
					throw Error(
						`Unknown variant “${token}”. Use an exact exported entry or vehicle code.`,
					);
				ids.add(matches[0].id);
			}
			const prior = old ? tags(active, old.id) : [];
			if (
				!old ||
				prior.length !== ids.size ||
				prior.some((id) => !ids.has(id))
			) {
				if (ids.size > 100) throw Error("Use up to 100 compatible variants.");
				change.compatible = [...ids];
				if (kind === "sku") data.fitMode = "Tagged";
			}
			if (
				old &&
				!change.compatible &&
				!change.stock &&
				[...new Set([...Object.keys(old.data), ...Object.keys(data)])].every(
					(k) => old.data[k] === data[k],
				)
			) {
				skipped++;
				continue;
			}
			changes.push(change);
		} catch (e) {
			errors.push(
				`Row ${index + 2} · ${e instanceof Error ? e.message : "Invalid data"}`,
			);
		}
	}
	if (
		changes.length > 100 ||
		new Blob([JSON.stringify({ inventory: changes })]).size > 95000
	)
		errors.push(
			"Split into batches of up to 100 changes and 95 KB of submitted data.",
		);
	return { changes, errors, skipped };
}
