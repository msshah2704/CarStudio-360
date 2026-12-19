import "reflect-metadata";
import { Controller, Get, Post, Module, Req } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
	database,
	listen,
	protect,
	scoped,
	type Request,
} from "../../packages/runtime";
import { balances as read, change as write } from "./inventory";
const db = database();
@Controller("api/inventory")
class Api {
	@Get("availability")
	availability(@Req() req: Request) {
		return scoped(
			db,
			req,
			async (c, u) =>
				Object.fromEntries(
					(
						await c.query(
							"select sku,quantity>0 as available from inventory_service.balances where branch=$1 and org=$2",
							[u.branch, u.org],
						)
					).rows.map((r) => [r.sku, r.available]),
				),
			true,
		);
	}
	@Get()
	get(@Req() req: Request) {
		return scoped(db, req, read);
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
	protect(app, "inventory", db);
	await listen(app, "inventory");
}
start();
