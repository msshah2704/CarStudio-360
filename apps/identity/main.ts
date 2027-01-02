import { showroom } from "./showroom";
import { enabled, drain } from "./alerts";
import * as reviews from "./reviews";
import {
	invite,
	createStaff,
	staffDetails,
	passwordChange,
	register,
	directory,
	changeAccess,
	registration,
	invitation,
} from "./accounts";
type Submission = IncomingMessage & { body: unknown; ip: string };
function throttle(ip: string, email: string) {
	for (const [key, max] of [
		[ip, 60],
		[digest(email), 8],
	] as const) {
		const n = (attempts.get(key) ?? 0) + 1;
		if (n > max) throw new HttpException("Try again later", 429);
		attempts.set(key, n);
	}
}
import "reflect-metadata";
import { database, protect, listen } from "../../packages/runtime";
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
	ConflictException,
} from "@nestjs/common";

import type { PoolClient } from "pg";
import { randomBytes } from "node:crypto";
import { digest, factor, hash, matches } from "../../packages/db/security";
import { login } from "../../packages/validation";
import type { IncomingMessage, ServerResponse } from "node:http";
const db = database();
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
	// A disconnect can arrive while password hashing is running between queries.
	let broken = false;
	const markBroken = () => {
		broken = true;
	};
	c.on("error", markBroken);
	try {
		await c.query("BEGIN");
		const result = await fn(c);
		await c.query("COMMIT");
		return result;
	} catch (e) {
		if (!broken) await c.query("ROLLBACK").catch(markBroken);
		throw e;
	} finally {
		c.off("error", markBroken);
		c.release(broken);
	}
}
const identity = `select m.id,m.org,m.branch,e.name,r.name as role,r.privileged,b.name as showroom,
 s.id as principal,s.email,s.factor,s.password,s.last_step,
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
	email: string;
	privileged: boolean;
	password: string;
	factor: string;
	last_step: string | null;
};
// Use exactly the /me allowlist for a successful sign-in. Identity rows also
// include password hashes and MFA material and must never be serialized.
async function sessionView(
	c: PoolClient,
	u: Pick<
		Identity,
		| "id"
		| "org"
		| "branch"
		| "name"
		| "email"
		| "role"
		| "showroom"
		| "permissions"
	>,
) {
	return {
		email: u.email,
		name: u.name,
		role: u.role,
		showroom: u.showroom,
		competition:
			process.env.DEMO_HOST === "render" &&
			!!process.env.PUBLIC_SHOWROOM_ID &&
			u.branch !== process.env.PUBLIC_SHOWROOM_ID,
		permissions: u.permissions,
		canOrder: await orderAccess(c, u),
		features: (process.env.SHOWROOM_FEATURES ?? "").split(","),
	};
}
async function scope(
	c: PoolClient,
	u: Pick<Identity, "id" | "org" | "branch">,
	action?: string,
) {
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
		if (token(req).startsWith("customer.")) {
			const u = (
				await c.query<Identity>(
					`select a.id,a.org,a.branch,a.name,a.email,'Customer' as role,b.name as showroom,array['workspace.read','products.read'] as permissions from identity_service.customer_session l join identity_service.customer a on a.id=l.account join showroom b on b.id=a.branch where l.digest=$1 and a.active and l.expires>now() and l.touched>now()-interval '30 minutes' for update of l`,
					[key],
				)
			).rows[0];
			if (!u) throw new UnauthorizedException();
			if (permission !== "workspace.read") throw new ForbiddenException();
			await c.query(
				"update identity_service.customer_session set touched=now() where digest=$1",
				[key],
			);
			return fn(c, u);
		}
		const u = (
			await c.query<Identity>(
				identity +
					` join login_session l on l.member=m.id where l.digest=$1 and s.active and m.active and (not r.privileged or l.mfa) and (not $2::boolean or l.mfa or not exists(select 1 from role_permission where role_id=r.id and code='accounts.manage')) and l.expires>now() and l.touched>now()-interval '30 minutes' for update of l`,
				[key, secure],
			)
		).rows[0];
		if (
			!u ||
			(secure && u.permissions.includes("accounts.manage") && !u.factor)
		)
			throw new UnauthorizedException();
		if (!u.permissions.includes(permission)) throw new ForbiddenException();
		await scope(c, u);
		await c.query("update login_session set touched=now() where digest=$1", [
			key,
		]);
		return fn(c, u);
	});
}
async function temporaryOwner(c: PoolClient, lock = false) {
	if (origin !== "http://localhost:3000") return;
	const result = await c.query<
		Pick<Identity, "id" | "org" | "branch" | "principal" | "password"> & {
			initial_digest: string;
		}
	>(
		`select setup.initial_digest,m.id,m.org,m.branch,s.id as principal,s.password
from identity_service.local_owner_setup setup join membership m on m.id=setup.member
join employee e on e.id=m.employee_id join staff s on s.id=e.principal join role r on r.id=m.role_id
where setup.used is null and s.email='admin@carstudio.local' and r.name='Studio Admin'
and m.active and s.active and s.factor is null and not r.privileged${lock ? " for update of setup,s" : ""}`,
	);
	const u = result.rows[0];
	if (u && digest(u.password) === u.initial_digest) return u;
}
import {
	content,
	publicSite,
	branding,
	saveBrand,
	staffCustomers,
	orderCustomers,
	orderAccess,
	placeOrder,
	documentData,
	updateSite,
	lookup,
	workspace,
	record,
} from "./operations";
@Controller("api")
class Api {
	@Get("branding") async brand(@Req() req: Submission) {
		if (token(req)) {
			try {
				return await authorized(req, "workspace.read", async (c, u) => {
					await scope(c, u);
					return branding(c);
				});
			} catch (e) {
				if (!(e instanceof UnauthorizedException)) throw e;
			}
		}
		return transaction((c) => branding(c, true));
	}
	@Post("branding") publishBrand(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", (c, u) =>
			saveBrand(c, u, req.body),
		);
	}
	@Get("cms/public") publicSite() {
		return transaction(publicSite);
	}
	@Get("cms") cms(@Req() req: Submission) {
		return authorized(req, "accounts.manage", content);
	}
	@Post("cms") publish(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", (c, u) =>
			updateSite(c, u, req.body),
		);
	}
	@Post("operations/document") document(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", (c, u) =>
			documentData(c, u, req.body),
		);
	}
	@Post("operations/directory") lookup(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", (c, u) => lookup(c, u, req.body));
	}
	@Get("staff/order-customers") orderCustomers(@Req() req: Submission) {
		return authorized(req, "workspace.read", orderCustomers);
	}
	@Post("staff/orders") placeOrder(@Req() req: Submission) {
		check(req);
		return authorized(req, "workspace.read", (c, u) =>
			placeOrder(c, u, req.body),
		);
	}
	@Get("customer/details") details(@Req() req: Submission) {
		return authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u);
			return reviews.details(c, u);
		});
	}
	@Get("reviews") reviewsList(@Req() req: Submission) {
		return authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u);
			return reviews.list(c, u);
		});
	}
	@Post("reviews") submitReview(@Req() req: Submission) {
		check(req);
		return authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u);
			return reviews.change(c, u, req.body, false);
		});
	}
	@Post("reviews/placement") moderate(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", (c, u) =>
			reviews.change(c, u, req.body, true),
		);
	}
	@Get("reviews/home") testimonials() {
		return transaction((c) => reviews.published(c, "home"));
	}
	@Get("reviews/public") publicReviews() {
		return transaction((c) => reviews.published(c, "reviews"));
	}
	@Post("reviews/public-media") publicMedia(@Req() req: Submission) {
		check(req);
		return transaction((c) => reviews.attachments(c, req.body));
	}
	@Post("reviews/media") reviewMedia(@Req() req: Submission) {
		check(req);
		return authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u);
			return reviews.attachments(c, req.body, u);
		});
	}
	@Get("customer/invoices") invoices(@Req() req: Submission) {
		return authorized(req, "workspace.read", async (c, u) => {
			if (u.role !== "Customer") throw new ForbiddenException();
			await scope(c, u);
			const result = await c.query(
				`select i.id, i.data - 'notes' as document,
 coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'kind','payment','reference',i.id,'amount',p.data->>'amount','day',p.day,'method',p.data->>'method') order by p.day,p.created)
 from identity_service.record p where p.org=i.org and p.branch=i.branch and p.kind='payment' and p.reference=i.id and p.person=i.person),'[]'::jsonb) as payments
 from identity_service.record i where i.org=$1 and i.branch=$2 and i.person=$3 and i.kind='invoice' order by i.day desc,i.created desc`,
				[u.org, u.branch, u.id],
			);
			console.info(
				JSON.stringify({
					event: "customer.invoices.read",
					requestId: req.headers["x-request-id"],
					count: result.rowCount,
				}),
			);
			return result.rows;
		});
	}
	@Get("staff/customers") myCustomers(@Req() req: Submission) {
		return authorized(req, "workspace.read", (c, u) => {
			if (u.role === "Customer") throw new ForbiddenException();
			return staffCustomers(c, u);
		});
	}
	@Get("showroom/:section") showroomRead(
		@Req() req: Submission & { params: { section: string } },
	) {
		return authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u);
			return showroom(c, u, req.params.section, undefined, digest(token(req)));
		});
	}
	@Post("showroom") showroomWrite(@Req() req: Submission) {
		check(req);
		return authorized(req, "workspace.read", async (c, u) => {
			await scope(c, u);
			return showroom(c, u, "write", req.body, digest(token(req)));
		});
	}
	@Get("operations") operations(@Req() req: Submission) {
		return authorized(req, "accounts.manage", workspace);
	}
	@Post("operations") record(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", (c, u) => record(c, u, req.body));
	}

	@Get("auth/owner")
	available() {
		return transaction(async (c) => ({
			available: Boolean(await temporaryOwner(c)),
		}));
	}
	@Post("auth/owner")
	async owner(
		@Req() req: Submission,
		@Res({ passthrough: true }) res: ServerResponse,
	) {
		check(req);
		const p = staffDetails.safeParse(req.body);
		if (!p.success || p.data.email === "admin@carstudio.local")
			throw new BadRequestException();
		const { email, password, name } = p.data;
		throttle(req.ip, email);
		const raw = randomBytes(32).toString("hex");
		await transaction(async (c) => {
			const u = await temporaryOwner(c, true);
			if (!u) throw new ForbiddenException();
			await c
				.query("update staff set email=$1,password=$2 where id=$3", [
					email,
					await hash(password),
					u.principal,
				])
				.catch((e: unknown) => {
					if ((e as { code?: string }).code === "23505")
						throw new ConflictException();
					throw e;
				});
			await c.query(
				"update employee set name=$1 where principal=$2 and org=$3",
				[name, u.principal, u.org],
			);
			await c.query(
				"update identity_service.local_owner_setup set used=now() where member=$1",
				[u.id],
			);
			await c.query("delete from login_session where member=$1", [u.id]);
			await c.query(
				"insert into login_session(digest,member,expires,mfa) values($1,$2,now()+interval '12 hours',false)",
				[digest(raw), u.id],
			);
			await scope(c, u, "owner.register");
		});
		setCookie(res, raw);
		return { ok: true };
	}
	@Post("auth/register")
	signup(@Req() req: Submission) {
		check(req);
		const p = registration.safeParse(req.body);
		if (!p.success) throw new BadRequestException();
		throttle(req.ip, p.data.email);
		return transaction((c) => register(c, p.data));
	}
	@Post("auth/customer")
	async customer(
		@Req() req: Submission,
		@Res({ passthrough: true }) res: ServerResponse,
	) {
		check(req);
		const p = login.safeParse(req.body);
		if (!p.success) throw new BadRequestException();
		const { email, password } = p.data;
		throttle(req.ip, email);
		const raw = `customer.${randomBytes(32).toString("hex")}`;
		const user = await transaction(async (c) => {
			const a = (
				await c.query(
					`select a.id,a.password,a.name,a.email,a.org,a.branch,b.name as showroom
					 from identity_service.customer a join showroom b on b.id=a.branch
					 where a.email=$1 and a.active for update of a`,
					[email],
				)
			).rows[0];
			if (!(await matches(password, a?.password ?? (await dummy))) || !a)
				throw new UnauthorizedException();
			await c.query(
				`with revoked as (delete from identity_service.customer_session where digest=$1 or expires<=now())
				insert into identity_service.customer_session(digest,account,expires) values($2,$3,now()+interval '12 hours')`,
				[digest(token(req)), digest(raw), a.id],
			);
			return sessionView(c, {
				...a,
				role: "Customer",
				permissions: ["workspace.read", "products.read"],
			});
		});
		setCookie(res, raw);
		return { ok: true, user };
	}
	@Get("accounts")
	accounts(@Req() req: IncomingMessage) {
		return authorized(req, "accounts.manage", directory);
	}
	@Post("accounts/staff")
	addStaff(@Req() req: Submission) {
		check(req);
		const p = staffDetails.safeParse(req.body);
		if (!p.success) throw new BadRequestException();
		return authorized(req, "accounts.manage", async (c, u) => {
			await scope(c, u, "staff.create");
			return createStaff(c, u, p.data);
		});
	}
	@Post("accounts/password")
	password(@Req() req: Submission) {
		check(req);
		const p = passwordChange.safeParse(req.body);
		if (!p.success || p.data.current === p.data.password)
			throw new BadRequestException();
		return authorized(req, "catalogue.read", async (c, u) => {
			throttle(req.ip, u.id);
			if (!(await matches(p.data.current, u.password)))
				throw new UnauthorizedException();
			const { email, password } = p.data;
			if (email !== undefined && !u.permissions.includes("accounts.manage"))
				throw new ForbiddenException();
			if (!password && (!email || email === u.email))
				throw new BadRequestException();
			const changed = await c
				.query(
					"update staff set password=$1,email=$2 where id=$3 and password=$4 and email=$5",
					[
						password ? await hash(password) : u.password,
						email ?? u.email,
						u.principal,
						u.password,
						u.email,
					],
				)
				.catch((error: unknown) => {
					if ((error as { code?: string }).code === "23505")
						throw new ConflictException();
					throw error;
				});
			if (!changed.rowCount) throw new UnauthorizedException();
			await c.query(
				"delete from login_session where member in (select m.id from membership m join employee e on m.employee_id=e.id where e.principal=$1) and digest<>$2",
				[u.principal, digest(token(req))],
			);
			if (email && email !== u.email) await scope(c, u, "email.change");
			if (password) await scope(c, u, "password.change");
			return { ok: true };
		});
	}
	@Post("accounts/invite")
	issue(@Req() req: Submission) {
		check(req);
		const p = invitation.safeParse(req.body);
		if (!p.success) throw new BadRequestException();
		return authorized(req, "customers.invite", async (c, u) => {
			await scope(c, u, `invite.${p.data.kind}`);
			return invite(c, u, p.data);
		});
	}
	@Post("accounts/toggle")
	toggle(@Req() req: Submission) {
		check(req);
		return authorized(req, "accounts.manage", async (c, u) => {
			await scope(c, u, "account.access");
			return changeAccess(c, u, req.body);
		});
	}
	@Get("internal/session")
	session(@Req() req: IncomingMessage) {
		return authorized(
			req,
			"workspace.read",
			async (_, { id, org, branch, permissions }) => ({
				id,
				org,
				branch,
				permissions,
			}),
		);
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
		throttle(req.ip, email);
		const raw = randomBytes(32).toString("hex");
		const user = await transaction(async (c) => {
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
			if (
				u.privileged ||
				u.factor ||
				(secure && u.permissions.includes("accounts.manage"))
			) {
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
			if (!u.permissions.includes("workspace.read"))
				throw new ForbiddenException();
			await scope(c, u);
			await c.query(
				`with revoked as (delete from login_session where digest=$1 or expires<=now()),
				logged as (insert into audit(org,branch,member,action) values($2,$3,$4,'login'))
				insert into login_session(digest,member,expires,mfa) values($5,$4,now()+interval '12 hours',$6)`,
				[
					digest(token(req)),
					u.org,
					u.branch,
					u.id,
					digest(raw),
					Boolean(u.factor),
				],
			);
			return sessionView(c, u);
		});
		setCookie(res, raw);
		return { ok: true, user };
	}
	@Get("me")
	me(@Req() req: IncomingMessage) {
		return authorized(req, "workspace.read", sessionView);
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
			if (enabled("free-alerts")) {
				await scope(c, u);
				await c.query(
					"delete from showroom_ops.destination where recipient=$1 and session_tag=$2 and channel='Push'",
					[u.id, digest(token(req))],
				);
			}
			if (u.role === "Customer") {
				await c.query(
					"delete from identity_service.customer_session where digest=$1",
					[digest(token(req))],
				);
				return;
			}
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
		!process.env.SERVICE_DB ||
		!process.env.MFA_KEY?.match(/^[a-f0-9]{64}$/) ||
		(!secure && origin !== "http://localhost:3000")
	)
		throw Error("Invalid API environment");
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
	protect(app, "identity", db);
	await listen(app, "identity");
	if (enabled("notifications")) {
		let active = false;
		setInterval(async () => {
			if (active) return;
			active = true;
			try {
				await transaction(drain);
			} catch {
				console.warn("Notification fanout delayed");
			} finally {
				active = false;
			}
		}, 3000).unref();
	}
}
start();
