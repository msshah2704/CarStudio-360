import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { validate } from "../infrastructure/production/preflight.mjs";
const key = () => randomBytes(32).toString("hex");
const web = {
	SERVICE: "web",
	NODE_ENV: "production",
	WEB_ORIGIN: "https://studio.example",
	GATEWAY_URL: "http://gateway:3100",
};
validate(web);
for (const [k, v] of Object.entries({
	DEBUG: "1",
	LOCAL_API_DOCS: "1",
	NODE_ENV: "development",
	WEB_ORIGIN: "http://localhost:3000",
	DATABASE_URL: "unexpected",
	SERVICE_KEY: key(),
	GATEWAY_URL: "https://elsewhere.invalid",
}))
	assert.throws(() => validate({ ...web, [k]: v }));
const service = {
	...web,
	SERVICE: "identity",
	SERVICE_KEY: key(),
	MFA_KEY: key(),
	PUBLIC_SHOWROOM_ID: crypto.randomUUID(),
	SERVICE_DB:
		"postgresql://studio_identity:" +
		key() +
		"@db.invalid/studio?sslmode=verify-full",
};
validate(service);
assert.throws(() => validate({ ...service, MFA_KEY: service.SERVICE_KEY }));
assert.throws(() =>
	validate({
		...service,
		SERVICE_DB: service.SERVICE_DB.replace("verify-full", "disable"),
	}),
);
console.log("PASS production preflight configuration");
