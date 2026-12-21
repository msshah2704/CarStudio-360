import pg from "pg";
import { write } from "../../apps/catalogue/catalogue.ts";
import {
	demoCars,
	sampleCategories,
	demoExtras,
	sampleFit,
} from "../../apps/web/app/demo/garage.ts";
const connectionString = process.env.DATABASE_URL;
const url = new URL(connectionString);
if (url.hostname !== "127.0.0.1" || url.pathname !== "/studio")
	throw Error("Local only");
const c = new pg.Client({ connectionString });
await c.connect();
try {
	await c.query("begin");
	const u = (
		await c.query(
			"select m.id,m.org,m.branch from membership m join showroom b on b.id=m.branch join role r on r.id=m.role_id where b.name='North Studio' and r.name='Owner' order by m.id limit 1",
		)
	).rows[0];
	u.permissions = ["catalogue.write"];
	await c.query(
		"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
		[u.org, u.branch],
	);
	async function add(kind, data) {
		const row = (
			await c.query(
				"select id,archived from catalogue where org=$1 and data->>'code'=$2",
				[u.org, data.code],
			)
		).rows[0];
		if (row) return row.archived ? null : row.id;
		return (await write(c, u, { action: "save", kind, data })).id;
	}
	const vehicles = [];
	for (const { id, ...data } of demoCars) {
		const vehicle = await add("vehicle", {
			...data,
			code: id,
			name: `${data.make} ${data.model} ${data.variant}`,
		});
		if (vehicle) vehicles.push({ vehicle, image: data.image });
	}
	for (const {
		id,
		name,
		price,
		image,
		kind,
		category,
		description,
	} of demoExtras) {
		const parent = await add("category", {
			code: sampleCategories[category],
			name: category,
		});
		if (!parent) continue;
		const item = await add(kind, {
			name,
			price,
			image,
			code: id,
			parent,
			...(kind === "service"
				? { scope: description }
				: {
						description,
						product: name,
						brand: "Studio",
						variant: "Standard",
						minimum: "0",
						unit: "pair",
						installation: "0",
					}),
		});
		if (!item) continue;
		if (
			(
				await c.query(
					"select 1 from catalogue where org=$1 and kind='fit' and parent=$2",
					[u.org, item],
				)
			).rowCount
		)
			continue;
		for (const v of vehicles)
			if (sampleFit(id, v.image))
				await write(c, u, {
					action: "save",
					kind: "fit",
					data: {
						parent: item,
						vehicle: v.vehicle,
						decision: "Allow",
						evidence: "Studio selection",
					},
				});
	}
	await c.query("commit");
} finally {
	await c.end();
}
