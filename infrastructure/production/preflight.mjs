import { Client } from "pg";
import { factor } from "../../packages/db/security.ts";

export function validate(e) {
	const service = e.SERVICE;
	function requireSetting(ok, field) {
		if (!ok) throw Error(field);
	}
	requireSetting(
		["web", "gateway", "identity", "worker", "catalogue", "inventory"].includes(
			service,
		),
		"service",
	);
	requireSetting(
		e.NODE_ENV === "production" &&
			!e.LOCAL_API_DOCS &&
			!e.DEBUG &&
			!e.NODE_OPTIONS &&
			e.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
		"runtime",
	);
	requireSetting(
		!e.DATABASE_URL &&
			!e.PROVISION_DB &&
			!e.API_DATABASE_URL &&
			!e.POSTGRES_PASSWORD,
		"privileged database credentials",
	);
	const key = (value) =>
		/^[a-f0-9]{64}$/.test(value ?? "") && new Set(value).size >= 8;
	const allowed =
		{
			gateway: ["IDENTITY_KEY", "INVENTORY_KEY", "CATALOGUE_KEY"],
			identity: ["SERVICE_KEY", "MFA_KEY"],
			inventory: ["SERVICE_KEY"],
			catalogue: ["SERVICE_KEY"],
		}[service] ?? [];
	for (const k of [
		"IDENTITY_KEY",
		"INVENTORY_KEY",
		"CATALOGUE_KEY",
		"SERVICE_KEY",
		"MFA_KEY",
	])
		requireSetting(allowed.includes(k) ? key(e[k]) : !e[k], k);
	requireSetting(
		new Set(allowed.map((k) => e[k])).size === allowed.length,
		"key separation",
	);
	if (["web", "gateway", "identity"].includes(service)) {
		const origin = new URL(e.WEB_ORIGIN);
		requireSetting(
			origin.origin === e.WEB_ORIGIN &&
				origin.protocol === "https:" &&
				origin.hostname.includes(".") &&
				!origin.hostname.endsWith(".local"),
			"HTTPS origin",
		);
	}
	if (service === "web")
		requireSetting(
			e.GATEWAY_URL ===
				(e.DEMO_HOST === "render"
					? "http://127.0.0.1:3100"
					: "http://gateway:3100"),
			"internal gateway",
		);
	if (service === "gateway")
		for (const [name, port] of [
			["identity", 3101],
			["catalogue", 3102],
			["inventory", 3103],
		])
			requireSetting(
				e[name.toUpperCase() + "_URL"] ===
					"http://" +
						(e.DEMO_HOST === "render" ? "127.0.0.1" : name) +
						":" +
						port,
				"internal upstream",
			);
	if (["web", "gateway"].includes(service))
		requireSetting(!e.SERVICE_DB, "unexpected database");
	else {
		const db = new URL(e.SERVICE_DB);
		requireSetting(
			["postgres:", "postgresql:"].includes(db.protocol) &&
				db.username === "studio_" + service &&
				db.password &&
				db.searchParams.get("sslmode") === "verify-full",
			"database transport and role",
		);
	}
	if (service === "worker") {
		const redis = new URL(e.REDIS_URL);
		requireSetting(
			redis.protocol === "rediss:" && redis.password && !redis.search,
			"queue TLS",
		);
	} else requireSetting(!e.REDIS_URL, "unexpected queue");
	if (service === "identity")
		requireSetting(
			/^[0-9a-f-]{36}$/i.test(e.PUBLIC_SHOWROOM_ID ?? ""),
			"showroom",
		);
}

async function checkDatabase(e) {
	const c = new Client({
		connectionString: e.SERVICE_DB,
		connectionTimeoutMillis: 5000,
		statement_timeout: 5000,
	});
	try {
		await c.connect();
		const result = await c.query(
			"select current_user as name,rolsuper,rolcreatedb,rolcreaterole,rolbypassrls,rolreplication from pg_roles where rolname=current_user",
		);
		const { name, ...flags } = result.rows[0];
		if (
			!c.connection.stream.authorized ||
			name !== "studio_" + e.SERVICE ||
			Object.values(flags).some(Boolean)
		)
			throw Error();
		if (e.SERVICE === "identity") {
			const { rows } = await c.query(
				`select distinct s.id,s.factor from staff s join employee e on e.principal=s.id join membership m on m.employee_id=e.id join role_permission p on p.role_id=m.role_id where m.branch=$1 and s.active and m.active and p.code='accounts.manage'`,
				[e.PUBLIC_SHOWROOM_ID],
			);
			if (
				rows.length < 2 ||
				(
					await c.query(
						"select 1 from identity_service.local_owner_setup union all select 1 from staff where email like '%.example' or email like '%.local' limit 1",
					)
				).rowCount
			)
				throw Error();
			const secrets = new Set();
			for (const row of rows) {
				secrets.add(factor(row.factor).secret.base32);
			}
			if (secrets.size !== rows.length) throw Error();
		}
	} finally {
		await c.end();
	}
}
if (import.meta.main && process.env.STUDIO_MODE !== "local") {
	try {
		validate(process.env);
		if (process.env.SERVICE_DB) await checkDatabase(process.env);
	} catch {
		console.error(
			"Launch blocked. Check service configuration, TLS, role privileges and administrator enrollment.",
		);
		process.exitCode = 1;
	}
}
