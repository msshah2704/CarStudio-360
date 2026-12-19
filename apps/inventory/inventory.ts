import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import type { Principal } from "../../packages/contracts";
import { whole, command } from "../../packages/validation/catalogue";
type Db = Pick<PoolClient, "query">;
export async function balances(c: Db, u: Principal) {
	const { rows } = await c.query(
		`select coalesce(o.sku,q.sku) as id,o.quantity::text,q.id as pending,q.quantity::text as requested,q.actor=$1 as own
 from inventory_service.balances o full join (select * from count_request where reviewer is null) q on q.sku=o.sku and o.branch=q.branch
 where coalesce(o.branch,q.branch)=$2 and coalesce(o.org,q.org)=$3`,
		[u.id, u.branch, u.org],
	);
	return Object.fromEntries(rows.map(({ id, ...entry }) => [id, entry]));
}
export async function change(c: Db, u: Principal, input: unknown) {
	const parsed = command.safeParse(input);
	if (!parsed.success) throw new BadRequestException();
	const cmd = parsed.data;
	if (cmd.action !== "review" && cmd.action !== "open")
		throw new BadRequestException();
	if (
		!u.permissions.includes(
			cmd.action === "open" ? "stock.count" : "stock.open",
		)
	)
		throw new ForbiddenException();
	await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
		u.org,
	]);
	const { id } = cmd;
	const sku = (
		await c.query(
			"select version,unit from catalogue_service.skus where id=$1 and org=$2",
			[id, u.org],
		)
	).rows[0];
	if (!sku) throw new NotFoundException();
	if (sku.version !== cmd.version)
		throw new ConflictException("Refresh before editing");
	const state = (await balances(c, u))[id];
	if (cmd.action === "review") {
		if (state?.pending !== cmd.request)
			throw new ConflictException("Count already reviewed or missing");
		if (state.own) throw new ForbiddenException("Another employee must review");
		const result = await c.query(
			"update count_request set approved=$1,reviewer=$2,reviewed=now() where id=$3 and reviewer is null and version=$4 and sku=$5",
			[cmd.approve, u.id, cmd.request, cmd.version, id],
		);
		if (!result.rowCount) throw new ConflictException("Count changed");
	} else {
		if (state) throw new ConflictException("Duplicate opening count");
		if (!whole(sku.unit, cmd.quantity))
			throw new BadRequestException("Check the stock unit");
		await c.query(
			"insert into count_request(org,branch,sku,quantity,actor,version) values($1,$2,$3,$4,$5,$6)",
			[u.org, u.branch, id, cmd.quantity, u.id, cmd.version],
		);
	}
	await c.query(
		"insert into audit(org,branch,member,action) values($1,$2,$3,$4)",
		[u.org, u.branch, u.id, `catalogue.${cmd.action}.${id}`],
	);
	return { id };
}
