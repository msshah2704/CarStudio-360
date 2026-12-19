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
	command,
	fields,
	validate,
	whole,
	type Row,
} from "../../packages/validation/catalogue";
import { resolveFit } from "./fit";
type User = { org: string; branch: string; id: string; permissions: string[] };
async function records(c: Connection, u: User) {
	return (
		await c.query<Row>(
			`select i.id,i.kind,i.version,i.archived,i.data,o.quantity::text,q.id as pending,q.quantity::text as requested,q.actor=$3 as own from catalogue i
 left join count_request q on q.sku=i.id and q.branch=$2 and q.reviewer is null
 left join opening o on o.sku=i.id and o.branch=$2 where i.org=$1 order by i.data->>'name',i.id`,
			[u.org, u.branch, u.id],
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
	if (
		!u.permissions.includes(
			cmd.action === "review"
				? "stock.open"
				: cmd.action === "open"
					? "stock.count"
					: "catalogue.write",
		)
	)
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
		if (cmd.action === "review") {
			if (!current || current.pending !== cmd.request)
				throw new ConflictException("Count already reviewed or missing");
			if (current.own)
				throw new ForbiddenException("Another employee must review");
			const changed = await c.query(
				"update count_request set approved=$1,reviewer=$2,reviewed=now() where id=$3 and reviewer is null and version=$4",
				[cmd.approve, u.id, cmd.request, cmd.version],
			);
			if (!changed.rowCount) throw new ConflictException("Count changed");
		} else if (cmd.action === "open") {
			if (current?.quantity !== null || current.pending)
				throw new ConflictException("Duplicate opening count");
			if (current?.kind !== "sku" || !whole(current.data.unit, cmd.quantity))
				throw new BadRequestException("Check the stock unit");
			await c.query(
				"insert into count_request(org,branch,sku,quantity,actor,version) values($1,$2,$3,$4,$5,$6)",
				[u.org, u.branch, id, cmd.quantity, u.id, cmd.version],
			);
		} else {
			if (current?.pending)
				throw new ConflictException("Review the pending count first");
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
				if (current?.kind === "sku" && Number(current.quantity) > 0)
					throw new ConflictException("Stock remains on hand");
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
		}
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
