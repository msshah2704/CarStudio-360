import {
	fields,
	validate,
	vehicleIdentity,
	type Row,
} from "../../../packages/validation/catalogue";
const details = Object.keys(fields.vehicle).filter(
	(k) => !["name", "code", "make", "model"].includes(k),
);
const columns = ["company", "model", ...details, "code", "version"];
const dangerous = /^[=+@-]/;
export function cell(value: string) {
	const safe =
		dangerous.test(value) || value.startsWith("'") ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
}
export function vehicleCsv(rows: Row[]) {
	const lines = [columns.join(",")];
	for (const { data: d, kind, version, archived } of rows) {
		if (archived || !["company", "model", "vehicle"].includes(kind)) continue;
		const values: Record<string, string> = {
			...d,
			company: kind === "company" ? d.name : d.make,
			model: kind === "model" ? d.name : d.model,
			version: String(version),
		};
		lines.push(columns.map((k) => cell(values[k] || "")).join(","));
	}
	return `\ufeff${lines.join("\r\n")}\r\n`;
}
export function parse(text: string) {
	const rows: string[][] = [];
	let row: string[] = [],
		value = "",
		quoted = false,
		closed = false;
	for (let i = 0; i <= text.length; i++) {
		const c = text[i] ?? "\n";
		if (quoted) {
			if (c !== '"') value += c;
			else if (text[i + 1] === '"') {
				value += '"';
				i++;
			} else {
				quoted = false;
				closed = true;
			}
		} else if (c === "," || c === "\n" || c === "\r") {
			row.push(value.trim().replace(/^'(?=['=+@-])/, ""));
			value = "";
			closed = false;
			if (c !== ",") {
				if (row.some(Boolean)) rows.push(row);
				row = [];
				if (c === "\r" && text[i + 1] === "\n") i++;
			}
		} else if (c === '"' && !value && !closed) quoted = true;
		else if (c === '"' || closed)
			throw Error(`Invalid quoting near CSV record ${rows.length + 1}`);
		else value += c;
	}
	if (quoted) throw Error("Missing closing quote in the CSV.");
	return rows;
}
type Change = {
	kind: "company" | "model" | "vehicle";
	id?: string;
	version?: number;
	data: Row["data"];
};
function key(kind: string, d: Row["data"]) {
	const keys =
		kind === "company"
			? ["name"]
			: kind === "model"
				? ["make", "name"]
				: vehicleIdentity;
	return JSON.stringify([kind, ...keys.map((k) => d[k]?.toLowerCase() || "")]);
}
export function previewCsv(text: string, rows: Row[]) {
	const [header, ...lines] = parse(text.replace(/^\ufeff/, ""));
	const aliases = new Map(
		Object.entries({
			make: "company",
			manufacturer: "company",
			color: "colour",
			paint: "colour",
			drivetrain: "drive",
			"body style": "body",
			"model year": "year",
			details: "notes",
		}),
	);
	const keys = header?.map(
		(k) => aliases.get(k.toLowerCase()) || k.toLowerCase(),
	);
	if (
		!keys?.includes("company") ||
		new Set(keys).size !== keys.length ||
		keys.some((k) => !columns.includes(k))
	)
		throw Error(
			"Use the template headers. Company is required and columns must be unique.",
		);
	if (!lines.length) throw Error("Add at least one record below the header.");
	const active = rows.filter((r) => !r.archived);
	const codes = new Map(
		rows.filter((r) => r.data.code).map((r) => [r.data.code.toLowerCase(), r]),
	);
	const existing = new Map(
		active
			.filter((r) => ["company", "model", "vehicle"].includes(r.kind))
			.map((r) => [key(r.kind, r.data), r]),
	);
	const linked = new Set(active.map((r) => r.data.vehicle).filter(Boolean));
	const seen = new Set<string>(),
		changes: Change[] = [],
		errors: string[] = [];
	let skipped = 0;
	for (const [index, line] of lines.entries()) {
		try {
			if (line.length !== keys.length)
				throw Error("Column count differs from the header.");
			const d = Object.fromEntries(keys.map((k, i) => [k, line[i]]));
			if (!d.company) throw Error("Company is missing.");
			const kind = details.some((k) => d[k])
				? "vehicle"
				: d.model
					? "model"
					: "company";
			const data: Row["data"] = {
				code: d.code || `V-${crypto.randomUUID()}`,
				name: d.company,
			};
			if (kind !== "company") {
				data.make = d.company;
				data.name = d.model;
			}
			if (kind === "vehicle") {
				data.model = d.model;
				for (const k of details) if (d[k]) data[k] = d[k];
				for (const k of ["model", "generation", "year", "variant", "colour"])
					if (!data[k]) throw Error(`Missing ${k}.`);
				data.name = [
					data.make,
					data.model,
					data.year,
					data.generation,
					data.variant,
					data.colour,
				].join(" ");
			}
			const byCode = d.code ? codes.get(d.code.toLowerCase()) : undefined;
			const match = existing.get(key(kind, data));
			const old = d.code ? byCode : match;
			if (
				old?.archived ||
				(old && old.kind !== kind) ||
				(match && match.id !== old?.id)
			)
				throw Error("Code or vehicle already exists on another record.");
			if (d.version && (!byCode || String(old?.version) !== d.version))
				throw Error("Outdated code or version. Export the latest CSV.");
			if (old) {
				data.code = old.data.code;
				if (kind === "vehicle") {
					for (const k of details)
						if (!keys.includes(k) && old.data[k]) data[k] = old.data[k];
					if (
						["make", "model", "year", "generation", "variant", "colour"].every(
							(k) => old.data[k] === data[k],
						)
					)
						data.name = old.data.name;
				}
			}
			if (
				Object.values(data).some((v) => v.length > 250 || v.includes("\0")) ||
				!validate(kind, data)
			)
				throw Error(
					"Check code, four-digit year and field lengths (250 maximum).",
				);
			const id = key(kind, data),
				code = data.code.toLowerCase();
			if (seen.has(id) || seen.has(`code:${code}`))
				throw Error("Duplicate record in file.");
			seen.add(id);
			seen.add(`code:${code}`);
			if (old) {
				if (Object.keys(fields[kind]).every((k) => data[k] === old.data[k])) {
					skipped++;
					continue;
				}
				if (!d.version)
					throw Error(
						"Use the exported code and version to update an existing record.",
					);
				if (
					kind === "vehicle" &&
					linked.has(old.id) &&
					key(kind, old.data) !== id
				)
					throw Error(
						"Linked vehicle. Add a separate variant with blank code and version.",
					);
			}
			changes.push({ kind, id: old?.id, version: old?.version, data });
		} catch (e) {
			errors.push(
				`Record ${index + 2} · ${e instanceof Error ? e.message : "Invalid data"}`,
			);
		}
	}
	if (
		changes.length > 200 ||
		new Blob([JSON.stringify({ vehicles: changes })]).size > 95000
	)
		errors.push(
			"Split the file into smaller batches of up to 200 changes and 95 KB of submitted data.",
		);
	return { changes, errors, skipped };
}
