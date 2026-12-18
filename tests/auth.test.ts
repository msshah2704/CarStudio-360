import { it, expect } from "vitest";
import { randomBytes } from "node:crypto";
import { hash, matches, seal, factor } from "../packages/db/security";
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
