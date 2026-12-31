import "reflect-metadata";
import { Query } from "@nestjs/common";
import { list, write } from "./catalogue";
import { NestFactory } from "@nestjs/core";
import {
	Controller,
	Module,
	Get,
	Post,
	Req,
	Res,
	ForbiddenException,
	UnauthorizedException,
	HttpException,
	BadRequestException,
} from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { Pool, type PoolClient } from "pg";
import { randomBytes } from "node:crypto";
import { digest, factor, hash, matches } from "../../packages/db/security";
import { login } from "../../packages/validation";
import type { IncomingMessage, ServerResponse } from "node:http";
const db = new Pool({ connectionString: process.env.API_DATABASE_URL });
const origin = process.env.WEB_ORIGIN;
const secure = origin?.startsWith("https://");
const cookie = secure ? "__Host-studio" : "studio";
const token = (req: IncomingMessage) =>
	req.headers.cookie
		?.split("; ")
		.find((v) => v.startsWith(`${cookie}=`))
		?.slice(cookie.length + 1) ?? "";
const dummy = hash(randomBytes(32).toString("hex"));
const attempts = new Map<string, number>();
setInterval(() => attempts.clear(), 60000).unref();
function check(req: IncomingMessage) {
	if (req.headers.origin !== origin || req.headers["x-studio"] !== "1")
		throw new ForbiddenException();
}
function setCookie(res: ServerResponse, value: string) {
	res.setHeader(
		"Set-Cookie",
		cookie +
			"=" +
			value +
			"; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
			(value ? 43200 : 0) +
			(secure ? "; Secure" : ""),
	);
}
async function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
	const c = await db.connect();
	try {
		await c.query("BEGIN");
		const result = await fn(c);
		await c.query("COMMIT");
		return result;
	} catch (e) {
		await c.query("ROLLBACK");
		throw e;
	} finally {
		c.release();
	}
}
const identity = `select m.id,m.org,m.branch,e.name,r.name as role,r.privileged,b.name as showroom,
 s.id as principal,s.factor,s.password,s.last_step,
 array(select code from role_permission where role_id=r.id) as permissions
 from membership m join employee e on m.employee_id=e.id join staff s on e.principal=s.id
 join showroom b on m.branch=b.id join role r on r.id=m.role_id `;
type Identity = {
	id: string;
	org: string;
	branch: string;
	name: string;
	role: string;
	showroom: string;
	permissions: string[];
	principal: string;
	privileged: boolean;
	password: string;
	factor: string;
	last_step: string | null;
};
async function scope(c: PoolClient, u: Identity, action?: string) {
	await c.query(
		"select set_config('studio.org',$1,true),set_config('studio.branch',$2,true)",
		[u.org, u.branch],
	);
	if (action)
		await c.query(
			"insert into audit(org,branch,member,action) values($1,$2,$3,$4)",
			[u.org, u.branch, u.id, action],
		);
}
function authorized(
	req: IncomingMessage,
	permission: string,
	fn: (c: PoolClient, u: Identity) => Promise<unknown>,
) {
	return transaction(async (c) => {
		const key = digest(token(req));
		const u = (
			await c.query<Identity>(
				identity +
					` join login_session l on l.member=m.id where l.digest=$1 and s.active and m.active and (not r.privileged or l.mfa) and l.expires>now() and l.touched>now()-interval '30 minutes' for update of l`,
				[key],
			)
		).rows[0];
		if (!u) throw new UnauthorizedException();
		if (!u.permissions.includes(permission)) throw new ForbiddenException();
		await scope(c, u);
		await c.query("update login_session set touched=now() where digest=$1", [
			key,
		]);
		return fn(c, u);
	});
}
@Controller("api")
class Api {
	@Get("catalogue")
	catalogue(@Req() req: IncomingMessage, @Query("vehicle") vehicle?: string) {
		return authorized(req, "catalogue.read", (c, u) => list(c, u, vehicle));
	}
	@Post("catalogue")
	change(@Req() req: IncomingMessage & { body: unknown }) {
		check(req);
		return authorized(req, "catalogue.read", (c, u) => write(c, u, req.body));
	}
	@Post("auth/login")
	async signIn(
		@Req() req: IncomingMessage & { body: unknown; ip: string },
		@Res({ passthrough: true }) res: ServerResponse,
	) {
		check(req);
		const parsed = login.safeParse(req.body);
		if (!parsed.success) throw new BadRequestException();
		const { email, password, otp } = parsed.data;
		for (const [key, max] of [
			[req.ip, 60],
			[digest(email), 8],
		] as const) {
			const n = (attempts.get(key) ?? 0) + 1;
			if (n > max) throw new HttpException("Try again later", 429);
			attempts.set(key, n);
		}
		const raw = randomBytes(32).toString("hex");
		await transaction(async (c) => {
			const rows = (
				await c.query<Identity>(
					identity +
						" where s.email=$1 and s.active and m.active for update of s",
					[email],
				)
			).rows;
			const u = rows[0];
			if (
				!(await matches(password, u?.password ?? (await dummy))) ||
				rows.length !== 1
			)
				throw new UnauthorizedException();
			if (u.privileged || u.factor) {
				if (!otp || !u.factor) throw new UnauthorizedException();
				const timestamp = Date.now(),
					delta = factor(u.factor).validate({
						token: otp,
						timestamp,
						window: 1,
					});
				const step = Math.floor(timestamp / 30000) + (delta ?? 0);
				if (delta === null || step <= Number(u.last_step))
					throw new UnauthorizedException();
				await c.query("update staff set last_step=$1 where id=$2", [
					step,
					u.principal,
				]);
			}
			await scope(c, u, "login");
			await c.query(
				"delete from login_session where digest=$1 or expires<=now()",
				[digest(token(req))],
			);
			await c.query(
				"insert into login_session(digest,member,expires,mfa) values($1,$2,now()+interval '12 hours',$3)",
				[digest(raw), u.id, Boolean(u.factor)],
			);
		});
		setCookie(res, raw);
		return { ok: true };
	}
	@Get("me")
	me(@Req() req: IncomingMessage) {
		return authorized(
			req,
			"workspace.read",
			async (_, { name, role, showroom, permissions }) => ({
				name,
				role,
				showroom,
				permissions,
			}),
		);
	}
	@Get("team")
	team(@Req() req: IncomingMessage) {
		return authorized(
			req,
			"team.read",
			async (c, u) =>
				(
					await c.query(
						"select e.name,r.name as role from membership m join employee e on e.id=m.employee_id join role r on r.id=m.role_id where m.org=$1 and m.branch=$2 and m.active order by e.name",
						[u.org, u.branch],
					)
				).rows,
		);
	}
	@Get("roles")
	roles(@Req() req: IncomingMessage) {
		return authorized(
			req,
			"roles.read",
			async (c, u) =>
				(
					await c.query(
						"select r.name,array_agg(p.code order by p.code) permissions from role r join role_permission p on p.role_id=r.id where r.org=$1 group by r.id",
						[u.org],
					)
				).rows,
		);
	}
	@Get("audit")
	audit(@Req() req: IncomingMessage) {
		return authorized(
			req,
			"audit.read",
			async (c) =>
				(
					await c.query(
						"select action,created from audit order by created desc limit 30",
					)
				).rows,
		);
	}
	@Post("auth/logout")
	async logout(
		@Req() req: IncomingMessage,
		@Res({ passthrough: true }) res: ServerResponse,
	) {
		check(req);
		await authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u, "logout");
			await c.query("delete from login_session where digest=$1", [
				digest(token(req)),
			]);
		});
		setCookie(res, "");
		return { ok: true };
	}
}
@Module({ controllers: [Api] })
class App {}
async function start() {
	if (
		!origin ||
		!process.env.API_DATABASE_URL ||
		!process.env.MFA_KEY?.match(/^[a-f0-9]{64}$/) ||
		(!secure && origin !== "http://localhost:3000")
	)
		throw Error("Invalid API environment");
	const app = await NestFactory.create(App);
	app.use((_req: IncomingMessage, res: ServerResponse, next: () => void) => {
		res.setHeader("Cache-Control", "no-store");
		next();
	});
	if (!secure)
		SwaggerModule.setup(
			"docs",
			app,
			SwaggerModule.createDocument(
				app,
				new DocumentBuilder().setTitle("MonsterTheCarWorld").setVersion("1").build(),
			),
		);
	await app.listen(3100, "127.0.0.1");
}
start();
