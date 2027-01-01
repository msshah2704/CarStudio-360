import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { expect, it } from "vitest";
import { changeAccess } from "../apps/identity/accounts";
import { factor, hash, matches, seal } from "../packages/db/security";
import { login } from "../packages/validation";

it("salts passwords and rejects incorrect input", async () => {
	const first = await hash("test");
	expect(first).not.toEqual(await hash("test"));
	expect(await matches("test", first)).toBe(true);
	expect(await matches("wrong", first)).toBe(false);
});
it("rejects scope injection", () => {
	const body = { email: "user@north.example", password: "test" };
	expect(login.safeParse(body).success).toBe(true);
	expect(login.safeParse({ ...body, org: "south" }).success).toBe(false);
});
it("authenticates encrypted MFA data", () => {
	process.env.MFA_KEY = randomBytes(32).toString("hex");
	const data = seal("JBSWY3DPEHPK3PXP");
	expect(factor(data).generate()).toHaveLength(6);
	process.env.MFA_KEY = randomBytes(32).toString("hex");
	expect(() => factor(data)).toThrow();
});

it.each([
	["Inventory", true, "Administrator", 3, false],
	["Inventory", true, "Owner", 2, true],
	["Administrator", false, "Administrator", 3, false],
	["Inventory", false, "Inventory", 0, true],
] as const)(
	"checks seats for %s (active=%s) to %s with %i other admins",
	async (previousRole, active, role, used, allowed) => {
		const u = { id: randomUUID(), org: randomUUID(), branch: randomUUID() };
		const id = randomUUID();
		const account = {
			id,
			kind: "staff",
			active,
			role: previousRole,
			enrolled: true,
			email: "test@example.com",
			name: "Test",
		};
		const queries: string[] = [];
		const db = {
			async query(sql: string, params: unknown[]) {
				queries.push(sql);
				if (sql.includes("as self")) return { rows: [account] };
				if (sql.includes("as used")) {
					expect(params).toEqual([u.org, u.branch, id, role]);
					expect(queries.at(-2)).toContain("pg_advisory_xact_lock");
					return { rows: [{ used }] };
				}
				return { rows: [{}] };
			},
		} as unknown as PoolClient;
		const result = changeAccess(
			db,
			u,
			active
				? {
						id,
						kind: "staff",
						name: account.name,
						email: account.email,
						role,
						previousRole,
					}
				: { id, kind: "staff", active: true },
		);
		if (allowed) await expect(result).resolves.toEqual({ ok: true });
		else await expect(result).rejects.toThrow("Maximum of three");
		expect(queries.some((sql) => sql.includes("update membership"))).toBe(
			allowed,
		);
		expect(queries.some((sql) => sql.includes("insert into audit"))).toBe(
			allowed,
		);
	},
);
