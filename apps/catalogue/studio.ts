import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { Principal } from "../../packages/contracts";
import { decimal, whole } from "../../packages/validation/catalogue";
import { list, write } from "./catalogue";

const item = z.strictObject({
	kind: z
		.enum(["vehicle", "sku", "service", "company", "model"])
		.default("sku"),
	id: z.uuid().optional(),
	version: z.int().positive().optional(),
	data: z.record(z.string(), z.string().max(250)),
	jpeg: z
		.string()
		.max(88000)
		.regex(/^\/9j\/[A-Za-z0-9+/]+=*$/)
		.optional(),
	stock: z
		.strictObject({
			previous: z.string().regex(decimal).nullable(),
			quantity: z.string().regex(decimal),
		})
		.optional(),
	compatible: z.array(z.uuid()).max(100).optional(),
});
const inventoryBatch = z.strictObject({
	inventory: z
		.array(
			item.omit({ jpeg: true }).extend({ kind: z.enum(["sku", "service"]) }),
		)
		.min(1)
		.max(100),
});
const productMove = z.strictObject({
	destination: z.uuid(),
	products: z
		.array(z.strictObject({ id: z.uuid(), version: z.int().positive() }))
		.min(1)
		.max(100),
});
const vehicleBatch = z.strictObject({
	vehicles: z
		.array(
			item
				.pick({ id: true, version: true, data: true })
				.extend({ kind: z.enum(["company", "model", "vehicle"]) }),
		)
		.min(1)
		.max(200),
});
export async function saveItem(
	c: PoolClient,
	u: Principal,
	body: unknown,
): Promise<{ id: string } | { saved: number } | { moved: number }> {
	if (
		!u.permissions.includes("price.edit") ||
		!u.permissions.includes("catalogue.write")
	)
		throw new ForbiddenException();
	if (body && typeof body === "object" && "inventory" in body) {
		const batch = inventoryBatch.safeParse(body);
		if (!batch.success) throw new BadRequestException();
		const entries = batch.data.inventory;
		if (
			new Set(entries.map((r) => r.data.code?.toLowerCase())).size !==
			entries.length
		)
			throw new BadRequestException();
		for (const entry of entries) await saveItem(c, u, entry);
		return { saved: entries.length };
	}
	if (body && typeof body === "object" && "products" in body) {
		const parsed = productMove.safeParse(body);
		if (!parsed.success) throw new BadRequestException();
		const { destination, products } = parsed.data;
		const unique = new Set(products.map((p) => p.id));
		if (unique.size !== products.length) throw new BadRequestException();
		const { rows } = await list(c, u);
		const active = new Map(
			rows.filter((r) => !r.archived).map((r) => [r.id, r]),
		);
		if (active.get(destination)?.kind !== "category")
			throw new BadRequestException();
		// Reuse the audited write path and version checks inside one scoped transaction.
		for (const { id, version } of products) {
			const row = active.get(id);
			if (
				!row ||
				!["sku", "service"].includes(row.kind) ||
				row.data.parent === destination
			)
				throw new BadRequestException();
			await write(c, u, {
				action: "save",
				kind: row.kind,
				id,
				version,
				data: { ...row.data, parent: destination },
			});
		}
		return { moved: products.length };
	}
	if (body && typeof body === "object" && "vehicles" in body) {
		const batch = vehicleBatch.safeParse(body);
		if (!batch.success) throw new BadRequestException();
		// All rows use the same scoped transaction, authorization, audit and fit guards.
		for (const row of batch.data.vehicles) {
			if (Boolean(row.id) !== Boolean(row.version))
				throw new BadRequestException();
			await write(c, u, { action: "save", ...row });
		}
		return { saved: batch.data.vehicles.length };
	}
	const parsed = item.safeParse(body);
	if (!parsed.success) throw new BadRequestException();
	const { kind, id, version, data, jpeg, stock, compatible } = parsed.data;
	if (
		(kind !== "sku" && stock) ||
		(compatible && !["sku", "service"].includes(kind)) ||
		(jpeg && !["sku", "service", "vehicle"].includes(kind)) ||
		Boolean(id) !== Boolean(version) ||
		(stock && !whole(data.unit, stock.quantity))
	)
		throw new BadRequestException();
	if (jpeg) {
		const bytes = Buffer.from(jpeg, "base64");
		if (bytes.length < 32 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9)
			throw new BadRequestException();
		const photo = await c.query(
			"insert into catalogue_service.photo(org,jpeg) values($1,$2) returning id",
			[u.org, bytes],
		);
		data.image = `photo:${photo.rows[0].id}`;
	}
	const saved = await write(c, u, {
		action: "save",
		kind,
		id,
		version,
		data,
	});
	if (stock) {
		const result = await c.query(
			"select inventory_service.set_balance($1,$2,$3,$4) as ok",
			[saved.id, u.id, stock.previous, stock.quantity],
		);
		if (!result.rows[0].ok)
			throw new ConflictException("Stock changed. Refresh and try again.");
	}
	if (compatible) {
		const existing = (await list(c, u)).rows.filter(
			(r) =>
				!r.archived &&
				r.kind === "fit" &&
				r.data.parent === saved.id &&
				r.data.evidence === "Studio selection" &&
				r.data.vehicle &&
				r.data.decision === "Allow" &&
				!r.data.condition,
		);
		for (const rule of existing)
			if (!compatible.includes(rule.data.vehicle))
				await write(c, u, {
					action: "archive",
					id: rule.id,
					version: rule.version,
				});
		for (const vehicle of new Set(compatible))
			if (!existing.some((r) => r.data.vehicle === vehicle))
				await write(c, u, {
					action: "save",
					kind: "fit",
					data: {
						parent: saved.id,
						decision: "Allow",
						vehicle,
						evidence: "Studio selection",
					},
				});
	}
	return saved;
}
export async function photo(c: PoolClient, u: Principal, id: string) {
	if (!z.uuid().safeParse(id).success) throw new BadRequestException();
	const result = await c.query(
		"select jpeg from catalogue_service.photo where org=$1 and id=$2",
		[u.org, id],
	);
	if (!result.rowCount) throw new NotFoundException();
	return { jpeg: result.rows[0].jpeg.toString("base64") };
}
export async function studio(c: PoolClient, u: Principal, vehicle: string) {
	const { rows, fit } = await list(c, u, vehicle);
	const active = rows.filter((r) => !r.archived);
	if (!vehicle)
		return active
			.filter((r) => r.kind === "vehicle")
			.map(({ id, data: d }) => ({
				id,
				make: d.make,
				model: d.model,
				variant: d.variant,
				year: d.year,
				colour: d.colour,
				image: d.image,
				generation: d.generation,
				interior: d.interior,
				engine: d.engine,
				fuel: d.fuel,
				transmission: d.transmission,
				drive: d.drive,
				seats: d.seats,
				doors: d.doors,
				body: d.body,
				notes: d.notes,
			}));
	const names = new Map(
		active.filter((r) => r.kind === "category").map((r) => [r.id, r.data.name]),
	);
	return active
		.filter((r) => fit[r.id]?.status === "Compatible")
		.map(({ id, kind, data: d }) => ({
			id,
			kind,
			name: d.name,
			image: d.image,
			tags: d.tags,
			description: d.description || d.scope || d.warranty,
			category: names.get(d.parent),
			unit: d.unit,
			price: fit[id].price,
			installation: d.installation || "0",
		}));
}
