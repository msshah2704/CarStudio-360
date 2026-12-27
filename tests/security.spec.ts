import { expect, test } from "@playwright/test";

test("documents have independent CSP nonces and private portals are not indexed", async ({
	request,
}) => {
	const nonces = new Set<string>();
	for (const route of ["/", "/customer", "/admin", "/staff"]) {
		const response = await request.get(route);
		const headers = response.headers();
		expect(headers["x-powered-by"]).toBeUndefined();
		expect(headers["x-frame-options"]).toBe("DENY");
		expect(headers["x-content-type-options"]).toBe("nosniff");
		if (route !== "/") expect(headers["x-robots-tag"]).toContain("noindex");
		const policy = headers["content-security-policy"];
		expect(policy).not.toContain("unsafe-eval");
		const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
		expect(nonce).toBeTruthy();
		if (nonce) nonces.add(nonce);
		expect(await response.text()).toContain('nonce="' + nonce + '"');
	}
	expect(nonces.size).toBe(4);
});

test("private data requires authentication and foreign origins are denied", async ({
	request,
}) => {
	for (const path of [
		"customer/details",
		"customer/invoices",
		"reviews",
		"team",
	]) {
		const response = await request.get("/api/v1/" + path);
		expect(response.status()).toBe(401);
		expect(response.headers()["cache-control"]).toContain("no-store");
	}
	const denied = await request.get("/api/v1/me", {
		headers: { origin: "https://elsewhere.invalid" },
	});
	expect(denied.status()).toBe(403);
	expect(denied.headers()["access-control-allow-origin"]).toBeUndefined();
});

test("invalid request bodies are rejected without echoing content", async ({
	request,
}) => {
	const headers = { origin: "http://localhost:3000", "x-studio": "1" };
	for (const [type, status] of [
		["text/plain", 415],
		["application/json", 400],
	] as const) {
		const response = await request.post("/api/v1/auth/login", {
			headers: { ...headers, "content-type": type },
			data: "invalid-test-marker",
		});
		expect(response.status()).toBe(status);
		expect(await response.text()).not.toContain("invalid-test-marker");
	}
});
