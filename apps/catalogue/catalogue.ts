import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
type Connection = Pick<PoolClient, "query">;
import {
	codes,
	vehicleIdentity,
	command,
	fields,
	validate,
	type Row,
} from "../../packages/validation/catalogue";
import { resolveFit } from "./fit";
type User = { org: string; branch: string; id: string; permissions: string[] };
async function records(c: Connection, u: User) {
	return (
		await c.query<Row>(
			`select i.id,i.kind,i.version,i.archived,i.data from catalogue i where i.org=$1 order by i.data->>'name',i.id`,
			[u.org],
		)
	).rows;
}
export async function list(c: Connection, u: User, vehicle?: string) {
	const rows = await records(c, u);
	const selected = rows.find(
		(r) => !r.archived && r.kind === "vehicle" && r.id === vehicle,
	);
	if (vehicle && !selected) throw new NotFoundException();
	return { rows, fit: selected ? resolveFit(rows, selected) : {} };
}
export async function write(c: Connection, u: User, input: unknown) {
	const parsed = command.safeParse(input);
	if (!parsed.success) throw new BadRequestException("Invalid request");
	const cmd = parsed.data;
	if (cmd.action === "open" || cmd.action === "review")
		throw new BadRequestException();
	if (!u.permissions.includes("catalogue.write"))
		throw new ForbiddenException();
	// Serialize catalogue mutations per organization, including dependency checks.
	await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
		u.org,
	]);
	const rows = await records(c, u);
	const active = rows.filter((r) => !r.archived);
	const current = active.find((r) => r.id === cmd.id);
	if (cmd.id && !current) throw new NotFoundException();
	if (current?.version !== cmd.version)
		throw new ConflictException("Refresh before editing");
	let id = cmd.id;
	try {
		if (
			current?.kind === "sku" &&
			!(
				await c.query("select inventory_service.guard_item($1,$2) as allowed", [
					id,
					cmd.action === "archive",
				])
			).rows[0].allowed
		)
			throw new ConflictException("Check pending counts or stock first");
		if (cmd.action === "archive") {
			if (
				active.some(
					(r) =>
						r.data.parent === id ||
						r.data.vehicle === id ||
						codes(r.data).includes(current?.data.code?.toLowerCase() ?? ""),
				)
			)
				throw new ConflictException("Archive dependent records first");

			await c.query(
				"update catalogue set archived=true,version=version+1 where id=$1",
				[id],
			);
		} else {
			const d = validate(cmd.kind, cmd.data);
			if (
				!d ||
				(current &&
					(cmd.kind !== current.kind ||
						current.data.code !== d.code ||
						current.data.unit !== d.unit))
			)
				throw new BadRequestException(
					"Check fields. Codes and units are permanent.",
				);
			if (cmd.kind === "category") {
				d.name = d.name.replace(/\s+/g, " ");
				if (
					active.some(
						(r) =>
							r.kind === "category" &&
							r.id !== id &&
							r.data.name.trim().replace(/\s+/g, " ").toLowerCase() ===
								d.name.toLowerCase(),
					)
				)
					throw new ConflictException("Category name already exists");
			}
			if (cmd.kind === "vehicle") {
				const same = (r: Row) =>
					vehicleIdentity.every(
						(k) =>
							(r.data[k] || "").toLowerCase() === (d[k] || "").toLowerCase(),
					);
				if (active.some((r) => r.kind === "vehicle" && r.id !== id && same(r)))
					throw new ConflictException("Duplicate vehicle");
				if (
					current &&
					!same(current) &&
					active.some((r) => r.data.vehicle === id)
				)
					throw new ConflictException(
						"Add a new variant or remove linked rules before changing fit details",
					);
			}
			for (const key of ["parent", "vehicle"]) {
				if (!d[key]) continue;
				let target = active.find((r) => r.id === d[key]);
				if (!target || !fields[cmd.kind][key].target?.includes(target.kind))
					throw new BadRequestException("Invalid reference");
				while (target) {
					if (target.id === id)
						throw new BadRequestException("Circular hierarchy");
					const next: string = target.data.parent;
					target = active.find((r) => r.id === next);
				}
			}
			if (cmd.kind === "package") {
				const parts = codes(d);
				if (
					new Set(parts).size !== parts.length ||
					parts.some(
						(code) =>
							!active.some(
								(r) =>
									["sku", "service"].includes(r.kind) &&
									r.data.code.toLowerCase() === code,
							),
					)
				)
					throw new BadRequestException(
						"Use distinct active product or service codes",
					);
			}
			const args = [d, d.parent ?? null, d.vehicle ?? null];
			if (id)
				await c.query(
					"update catalogue set data=$1,parent=$2,vehicle=$3,version=version+1 where id=$4",
					[...args, id],
				);
			else
				id = (
					await c.query(
						"insert into catalogue(data,parent,vehicle,kind,org) values($1,$2,$3,$4,$5) returning id",
						[...args, cmd.kind, u.org],
					)
				).rows[0].id;
		}
		await c.query(
			"insert into catalogue_revision select org,id,version,to_jsonb(i),$2,now() from catalogue i where id=$1",
			[id, u.id],
		);
		await c.query(
			"insert into audit(org,branch,member,action) values($1,$2,$3,$4)",
			[u.org, u.branch, u.id, `catalogue.${cmd.action}.${id}`],
		);
		if (!id) throw Error("Missing catalogue identity");
		return { id };
	} catch (e) {
		if ((e as { code?: string }).code === "23505")
			throw new ConflictException(
				"Duplicate code, barcode, rate or opening count",
			);
		throw e;
	}
}
