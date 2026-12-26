import { actions } from "../../packages/validation/showroom";
import { cents, decimalValue } from "../../packages/validation/operations";
import "reflect-metadata";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";

import { All, Controller, Module, Req, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { ServerResponse } from "node:http";
import { principal } from "../../packages/contracts";
import { command, type Row } from "../../packages/validation/catalogue";
import { protect, listen, send, type Request } from "../../packages/runtime";
import { Channel, type Reply, failure } from "./channel";
const showroomChannel = new Channel("identity");
const reviewChannel = new Channel("identity");
const identity = new Channel("identity"),
	catalogue = new Channel("catalogue"),
	inventory = new Channel("inventory");
const limits = new Map<string, number>();
setInterval(() => limits.clear(), 60000).unref();
const origin = process.env.WEB_ORIGIN;
if (!origin) throw Error("Missing WEB_ORIGIN");
const identityRoutes = [
	...[
		"partners",
		"tasks",
		"quotes",
		"referrals",
		"inbox",
		"settings",
		"features",
	].map((k) => "GET showroom/" + k),
	"POST showroom",
	"GET branding",
	"POST branding",
	"GET cms/public",
	"GET cms",
	"POST cms",
	"GET operations",
	"GET staff/customers",
	"GET customer/invoices",
	"GET customer/details",
	"GET reviews",
	"POST reviews",
	"POST reviews/placement",
	"GET reviews/home",
	"GET reviews/public",
	"POST reviews/public-media",
	"POST reviews/media",
	"GET staff/order-customers",
	"POST staff/orders",
	"POST operations",
	"POST operations/directory",
	"POST operations/document",
	"GET me",
	"GET team",
	"GET audit",
	"GET roles",
	"POST auth/login",
	"POST auth/register",
	"GET auth/owner",
	"POST auth/owner",
	"POST auth/customer",
	"GET accounts",
	"POST accounts/toggle",
	"POST accounts/invite",
	"POST accounts/staff",
	"POST accounts/password",
	"POST auth/logout",
];
@Controller("api")
class Gateway {
	@All("*path")
	async handle(@Req() req: Request, @Res() res: ServerResponse) {
		const until = Date.now() + 5000;
		const respond = ({ status, body, cookie }: Reply) => {
			if (cookie) res.setHeader("Set-Cookie", cookie);
			send(
				res,
				status,
				status >= 400
					? { ...(body as object), requestId: req.headers["x-request-id"] }
					: body,
			);
		};
		const address = req.socket.remoteAddress ?? "unknown";
		const n = (limits.get(address) ?? 0) + 1;
		limits.set(address, n);
		if (n > 600)
			return send(res, 429, { message: "Please wait before retrying" });
		const url = new URL(req.url ?? "/", "http://localhost");
		const legacy = !url.pathname.startsWith("/api/v1/");
		const path = url.pathname.replace(/^\/api\/(v1\/)?/, "");
		const post = req.method === "POST";
		if (
			post &&
			(req.headers.origin !== origin || req.headers["x-studio"] !== "1")
		)
			return send(res, 403, { message: "Forbidden" });
		if (path === "showroom" && post) {
			const input = actions.safeParse(req.body);
			if (!input.success) return send(res, 400, { message: "Invalid request" });
			const d = input.data;
			if (d.action === "quote") {
				const auth = await identity.call(req, "internal/session", until);
				if (auth.status !== 200) return respond(auth);
				const actor = principal.safeParse(auth.body);
				if (!actor.success) return respond(failure("identity"));
				const read = Object.assign(Object.create(req), { method: "GET" });
				const [cars, items] = await Promise.all(
					["", "" + d.vehicleId].map((value) =>
						catalogue.call(
							read,
							"catalogue/studio?vehicle=" + encodeURIComponent(value),
							until,
							actor.data,
						),
					),
				);
				if (cars.status !== 200 || items.status !== 200)
					return respond(failure("catalogue"));
				const car = (cars.body as Record<string, string>[]).find(
					(v) => v.id === d.vehicleId,
				);
				if (
					!car ||
					[car.make, car.model, car.variant, car.year, car.colour]
						.filter(Boolean)
						.join(" ") !== d.vehicle
				)
					return send(res, 409, { message: "Vehicle changed" });
				for (const l of d.lines) {
					const product = (items.body as Record<string, string>[]).find(
						(p) => p.id === l.id,
					);
					if (
						!product ||
						!(
							l.name === product.name ||
							(/ppf|paint protection film/i.test(product.name) &&
								l.name.startsWith(product.name + " · "))
						) ||
						cents(l.price) !==
							cents(product.price) + cents(product.installation) ||
						cents(l.tax) !== 0n
					)
						return send(res, 409, { message: "Refresh pricing" });
					l.category = product.category || "";
					l.warranty = "";
					l.price = decimalValue(cents(l.price));
				}
				req.body = d;
			}
		}
		if (identityRoutes.includes(`${req.method} ${path}`))
			return respond(
				await (path.startsWith("showroom")
					? showroomChannel
					: path.startsWith("reviews")
						? reviewChannel
						: identity
				).call(req, path, until),
			);
		if (
			![
				"catalogue",
				"inventory",
				"products",
				"studio",
				"photo",
				"items",
			].includes(path) ||
			!["GET", "POST"].includes(req.method ?? "")
		)
			return send(res, 404, { message: "Unknown route" });
		const auth = await identity.call(req, "internal/session", until);
		if (auth.status !== 200) return respond(auth);
		const parsed = principal.safeParse(auth.body);
		if (!parsed.success) return respond(failure("identity"));
		const actor = parsed.data;
		if (path === "items") {
			if (
				!post ||
				!actor.permissions.includes("price.edit") ||
				!actor.permissions.includes("catalogue.write")
			)
				return send(res, 403, { message: "Admin required" });
			return respond(
				await catalogue.call(req, "catalogue/items", until, actor),
			);
		}
		if (path === "studio" || path === "photo") {
			if (
				post ||
				!actor.permissions.some(
					(p) => p === "products.read" || p === "catalogue.read",
				)
			)
				return send(res, 403, { message: "Forbidden" });
			const key = path === "photo" ? "id" : "vehicle",
				value = url.searchParams.get(key) ?? "";
			const query = catalogue.call(
				req,
				`catalogue/${path}?${key}=${encodeURIComponent(value)}`,
				until,
				actor,
			);
			if (path === "photo" || !value) return respond(await query);
			const [items, stock] = await Promise.all([
				query,
				inventory.call(req, "inventory/availability", until, actor),
			]);
			if (items.status !== 200) return respond(items);
			const counts =
				stock.status === 200 ? (stock.body as Record<string, boolean>) : {};
			return respond({
				...items,
				body: (items.body as { id: string; kind: string }[]).map((r) => ({
					...r,
					available: r.kind === "sku" ? counts[r.id] : undefined,
				})),
			});
		}
		if (path === "products") {
			if (
				!actor.permissions.includes(post ? "price.edit" : "products.read") &&
				(post || !actor.permissions.includes("catalogue.read"))
			)
				return send(res, 403, { message: "Forbidden" });
			return respond(
				await catalogue.call(req, "catalogue/products", until, actor),
			);
		}
		if (!actor.permissions.includes("catalogue.read"))
			return send(res, 403, { message: "Forbidden" });
		if (post) {
			const result = command.safeParse(req.body);
			if (!result.success)
				return send(res, 400, { message: "Invalid command" });
			const stock = ["open", "review"].includes(result.data.action);
			if ((!legacy || path === "inventory") && stock !== (path === "inventory"))
				return send(res, 400, { message: "Wrong command route" });
			return respond(
				await (stock ? inventory : catalogue).call(
					req,
					stock ? "inventory" : "catalogue",
					until,
					actor,
				),
			);
		}
		if (path === "inventory")
			return respond(await inventory.call(req, path, until, actor));
		const vehicle = url.searchParams.get("vehicle") ?? "";
		const read = catalogue.call(
			req,
			`catalogue?vehicle=${encodeURIComponent(vehicle)}`,
			until,
			actor,
		);
		if (!legacy) return respond(await read);
		const [items, counts] = await Promise.all([
			read,
			inventory.call(req, "inventory", until, actor),
		]);
		if (items.status !== 200) return respond(items);
		if (counts.status !== 200) return respond(counts);
		const stock = counts.body as Record<string, object>;
		const data = items.body as { rows: Row[] };
		data.rows = data.rows.map((r) => ({
			...r,
			quantity: null,
			pending: null,
			requested: null,
			own: false,
			...stock[r.id],
		}));
		return respond(items);
	}
}
@Module({ controllers: [Gateway] })
class App {}
async function start() {
	const app = await NestFactory.create<
		import("@nestjs/platform-express").NestExpressApplication
	>(App, { logger: false, bodyParser: false });
	app.useBodyParser("json", {
		limit: "4mb",
		inflate: false,
		type: (req: import("node:http").IncomingMessage) =>
			/^\/api\/(v1\/)?reviews$/.test(req.url ?? "") &&
			req.method === "POST" &&
			!!req.headers["content-type"]?.startsWith("application/json"),
	});
	app.useBodyParser("json", { limit: "100kb" });
	protect(app, "gateway");
	if (origin === "http://localhost:3000") {
		const schema = SwaggerModule.createDocument(
			app,
			new DocumentBuilder()
				.setTitle("CarStudio staff API")
				.setVersion("1")
				.addCookieAuth("studio")
				.build(),
		);
		schema.paths = {};
		for (const entry of [
			...identityRoutes,
			"GET studio",
			"GET photo",
			"POST items",
			"GET products",
			"POST products",
			"GET catalogue",
			"POST catalogue",
			"GET inventory",
			"POST inventory",
		]) {
			const [verb, route] = entry.split(" ");
			const path = `/api/v1/${route}`;
			schema.paths[path] = {
				...schema.paths[path],
				[verb.toLowerCase()]: {
					summary: route,
					security: [
						"auth/login",
						"auth/owner",
						"auth/register",
						"auth/customer",
					].includes(route)
						? []
						: [{ cookie: [] }],
					responses: {
						[verb === "GET" ? "200" : "201"]: { description: "OK" },
						"503": { description: "Unavailable or maintenance" },
					},
				},
			};
		}
		SwaggerModule.setup("docs", app, schema);
	}
	await listen(app, "gateway");
}
start();
