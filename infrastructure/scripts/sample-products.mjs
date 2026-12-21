import {
	demoExtras,
	sampleCategories,
} from "../../apps/web/app/demo/garage.ts";
import pg from "pg";
import { write } from "../../apps/catalogue/catalogue.ts";
const connectionString = process.env.DATABASE_URL;
if (new URL(connectionString).hostname !== "127.0.0.1")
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
		const find = async () =>
			(
				await c.query(
					"select id from catalogue where org=$1 and data->>'code'=$2",
					[u.org, data.code],
				)
			).rows[0]?.id;
		if (!(await find())) await write(c, u, { action: "save", kind, data });
		return find();
	}
	for (const [code, name, price, image, description, unit] of [
		[
			"CS-RIM",
			"Apex alloy wheel",
			"14500",
			"wheel",
			"Satin graphite finish with a split-spoke profile. Priced per wheel.",
			"piece",
		],
		[
			"CS-CAM",
			"Dual dash camera",
			"8990",
			"camera",
			"Front and rear recording with a compact windscreen mount.",
			"set",
		],
		[
			"CS-MAT",
			"Contour floor mats",
			"3490",
			"mats",
			"Deep channels catch dust and water. Raised edges protect the footwell.",
			"set",
		],
		[
			"CS-AUD",
			"Pulse component speakers",
			"6790",
			"audio",
			"Paired mid-bass drivers and separate tweeters for detailed cabin sound.",
			"pair",
		],
	]) {
		const category = demoExtras.find((e) => e.id === code).category;
		const parent = await add("category", {
			code: sampleCategories[category],
			name: category,
		});
		await add("sku", {
			code,
			name,
			price,
			image,
			description,
			unit,
			parent,
			product: name,
			brand: "Studio",
			variant: "Standard",
			minimum: "0",
			installation: "0",
		});
	}
	await c.query("commit");
} finally {
	await c.end();
}
