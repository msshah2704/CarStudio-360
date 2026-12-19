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
import { list, write } from "./catalogue";
const db = database();
@Controller("api/catalogue")
class Api {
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
