import "reflect-metadata";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
	Controller,
	Get,
	Post,
	Module,
	Req,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
	database,
	listen,
	protect,
	scoped,
	type Request,
} from "../../packages/runtime";
import { studio, saveItem, photo } from "./studio";
import { list, write } from "./catalogue";
import { z } from "zod";
import { price } from "../../packages/validation/catalogue";
const update = z.strictObject({
	id: z.uuid(),
	version: z.int().positive(),
	price: z.string().regex(price),
});
const db = database();
@Controller("api/catalogue")
class Api {
	@Get("studio")
	studio(@Req() req: Request) {
		const vehicle =
			new URL(req.url ?? "", "http://localhost").searchParams.get("vehicle") ??
			"";
		return scoped(db, req, (c, u) => studio(c, u, vehicle), true);
	}
	@Get("photo")
	photo(@Req() req: Request) {
		const id =
			new URL(req.url ?? "", "http://localhost").searchParams.get("id") ?? "";
		return scoped(db, req, (c, u) => photo(c, u, id), true);
	}
	@Post("items")
	item(@Req() req: Request) {
		return scoped(db, req, (c, u) => saveItem(c, u, req.body));
	}

	@Get("products")
	products(@Req() req: Request) {
		return scoped(
			db,
			req,
			async (c, u) =>
				(
					await c.query(
						"select id,data->>'name' as name,data->>'image' as image,data->>'description' as description,data->>'price' as price from catalogue where org=$1 and kind='sku' and not archived order by name,id",
						[u.org],
					)
				).rows,
			true,
		);
	}
	@Post("products")
	change(@Req() req: Request) {
		return scoped(db, req, async (c, u) => {
			if (
				!u.permissions.includes("price.edit") ||
				!u.permissions.includes("catalogue.write")
			)
				throw new ForbiddenException();
			const p = update.safeParse(req.body);
			if (!p.success) throw new BadRequestException();
			const { id, version, price } = p.data;
			const item = (
				await c.query(
					"select data from catalogue where org=$1 and kind='sku' and id=$2 and not archived",
					[u.org, id],
				)
			).rows[0];
			if (!item) throw new NotFoundException();
			// Only the selling price comes from the caller. write rechecks the version under lock.
			return write(c, u, {
				action: "save",
				kind: "sku",
				id,
				version,
				data: { ...item.data, price },
			});
		});
	}
	@Get()
	get(@Req() req: Request) {
		return scoped(db, req, (c, u) =>
			list(
				c,
				u,
				new URL(req.url ?? "", "http://localhost").searchParams.get(
					"vehicle",
				) ?? "",
			),
		);
	}
	@Post()
	post(@Req() req: Request) {
		return scoped(db, req, (c, u) => write(c, u, req.body));
	}
}
@Module({ controllers: [Api] })
class App {}
async function start() {
	const app = await NestFactory.create(App, { logger: false });
	protect(app, "catalogue", db);
	await listen(app, "catalogue");
}
start();
