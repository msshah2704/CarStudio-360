import type { Pool, PoolClient } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { sendFree } from "../apps/worker/free-alerts";
import { actions } from "../packages/validation/showroom";

const email = "customer@example.test";
const job = {
	id: "notice",
	org: "a",
	branch: "b",
	recipient: "user",
	channel: "Email",
	external_route: "customer",
	event: "Account created",
	address: email,
	attempts: 0,
	created: new Date(),
};
function setup(delivery?: Parameters<typeof sendFree>[3]) {
	vi.stubEnv("ALERT_ORG", "a");
	vi.stubEnv("ALERT_BRANCH", "b");
	vi.stubEnv("ALERT_POLICY", "free-only");
	vi.stubEnv("DEMO_HOST", undefined);
	vi.stubEnv("ALERT_FROM", "alerts@example.test");
	vi.stubEnv("RESEND_API_KEY", "mock");
	vi.stubEnv("CF_EMAIL_ACCOUNT", "a".repeat(32));
	vi.stubEnv("CF_EMAIL_TOKEN", "mock");
	vi.stubEnv("CF_VERIFIED_EMAILS", "");
	const post = vi.fn().mockResolvedValue(Response.json({ id: "test" }));
	vi.stubGlobal("fetch", post);
	const quota = vi.fn().mockResolvedValue({ rowCount: 1 });
	const lookup = vi.fn().mockResolvedValue({ rows: [{ address: email }] });
	const send = (overrides: Partial<typeof job> = {}) =>
		sendFree(
			{ query: quota } as unknown as Pool,
			{ query: lookup } as unknown as PoolClient,
			{ ...job, ...overrides },
			delivery,
		);
	return { post, quota, lookup, send };
}
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});
it("keeps disabled, unverified, cross-branch, revoked, and over-budget sends offline", async () => {
	const { send, post, quota, lookup } = setup();
	for (const channel of ["SMS", "WhatsApp"]) await send({ channel });
	await send({ external_route: "team" });
	await send({ branch: "other" });
	lookup.mockResolvedValueOnce({ rows: [] });
	await send();
	quota.mockResolvedValueOnce({ rowCount: 0 });
	await send();
	vi.stubEnv("DEMO_HOST", "render");
	await send();
	expect(quota).toHaveBeenCalledTimes(1);
	expect(post).not.toHaveBeenCalled();
});
it("counts retries and reuses the Resend idempotency key without sending workshop data", async () => {
	const { send, post, quota } = setup();
	post.mockRejectedValueOnce(new Error("timeout"));
	expect((await send()).status).toBe("Retry");
	expect((await send({ attempts: 1 })).status).toBe("Accepted");
	expect(quota).toHaveBeenCalledTimes(2);
	for (const [url, init] of post.mock.calls) {
		expect(url).toBe("https://api.resend.com/emails");
		expect(init.headers["Idempotency-Key"]).toBe(job.id);
		expect(Object.keys(JSON.parse(init.body)).sort()).toEqual([
			"from",
			"subject",
			"text",
			"to",
		]);
	}
});
it("only routes verified internal destinations through Cloudflare", async () => {
	const { send, post, quota } = setup();
	vi.stubEnv("CF_VERIFIED_EMAILS", email);
	post.mockResolvedValueOnce(
		Response.json({ success: true, result: { queued: [email] } }),
	);
	expect((await send({ external_route: "team" })).status).toBe("Accepted");
	expect(post.mock.calls[0][0]).toMatch(/^https:\/\/api\.cloudflare\.com\//);
	expect(quota).not.toHaveBeenCalled();
});
it("rejects delivery address and identity overrides", () => {
	expect(
		actions.safeParse({ action: "notifyEmail", enabled: true, address: email })
			.success,
	).toBe(false);
	expect(
		actions.safeParse({
			action: "notifyPush",
			token: "x".repeat(90),
			recipient: "someone",
		}).success,
	).toBe(false);
});
it("uses only a generic data message for browser alerts", async () => {
	const { send, post, quota, lookup } = setup();
	const { generateKeyPairSync } = await import("node:crypto");
	const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
	vi.stubEnv(
		"FCM_SERVICE_ACCOUNT",
		JSON.stringify({
			client_email: "test@example.test",
			project_id: "test-project",
			private_key: privateKey.export({ format: "pem", type: "pkcs8" }),
		}),
	);
	lookup.mockResolvedValueOnce({ rows: [{ address: "device-token" }] });
	post
		.mockResolvedValueOnce(Response.json({ access_token: "mock" }))
		.mockResolvedValueOnce(Response.json({ name: "test" }));
	expect(
		(await send({ channel: "Push", event: "Assigned", external_route: "team" }))
			.status,
	).toBe("Accepted");
	expect(JSON.parse(post.mock.calls[1][1].body).message).toEqual({
		token: "device-token",
		data: { kind: "assignment" },
		webpush: { headers: { TTL: "300" } },
	});
	expect(quota).not.toHaveBeenCalled();
});

it("restricts native subscriptions to recognized HTTPS push services", () => {
	const valid = (endpoint: string) =>
		actions.safeParse({
			action: "notifyPush",
			token: {
				endpoint,
				keys: { auth: "a".repeat(22), p256dh: "B".repeat(87) },
			},
		}).success;
	expect(valid("https://fcm.googleapis.com/fcm/send/demo:token")).toBe(true);
	expect(valid("https://web.push.apple.com/test")).toBe(true);
	expect(valid("https://updates.push.services.mozilla.com/wpush/v2/test")).toBe(
		true,
	);
	expect(valid("https://example.test/fcm/send/test")).toBe(false);
	expect(valid("http://fcm.googleapis.com/fcm/send/test")).toBe(false);
});
it("keeps the demo exception limited to opted-in team assignment push", async () => {
	const deliver = vi
		.fn()
		.mockResolvedValue({ statusCode: 201, body: "", headers: {} });
	const { send, lookup, post } = setup(deliver);
	vi.stubEnv("DEMO_HOST", "render");
	vi.stubEnv("PUSH_PUBLIC", "mock");
	vi.stubEnv("PUSH_PRIVATE", "mock");
	const assignment = {
		channel: "Push",
		event: "Assigned",
		external_route: "team",
	};
	await send();
	await send({ ...assignment, branch: "wrong" });
	await send({ ...assignment, event: "Task completed" });
	lookup.mockResolvedValueOnce({ rows: [] });
	await send(assignment);
	expect(deliver).not.toHaveBeenCalled();
	lookup.mockResolvedValueOnce({
		rows: [
			{
				address: JSON.stringify({
					endpoint: "https://web.push.apple.com/test",
					keys: { auth: "a".repeat(22), p256dh: "B".repeat(87) },
				}),
			},
		],
	});
	expect((await send(assignment)).status).toBe("Accepted");
	expect(deliver).toHaveBeenCalledTimes(1);
	expect(deliver.mock.calls[0][1]).toBe(
		JSON.stringify({ data: { kind: "assignment" } }),
	);
	expect(post).not.toHaveBeenCalled();
});
