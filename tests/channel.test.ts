import { it, expect, vi, afterEach } from "vitest";
import { Channel } from "../apps/gateway/channel";
import type { Request } from "../packages/runtime";
const req = { headers: {}, method: "POST", body: {} } as unknown as Request;
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});
it("does not replay a write and isolates the breaker until a recovery probe succeeds", async () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	const fetch = vi.fn(async () => new Response("{}", { status: 503 }));
	vi.stubGlobal("fetch", fetch);
	const channel = new Channel("identity", "http://localhost", "a".repeat(64));
	const send = () => channel.call(req, "auth/login", Date.now() + 1000);
	for (let n = 0; n < 12; n++) expect((await send()).status).toBe(503);
	expect(fetch).toHaveBeenCalledTimes(10);
	vi.setSystemTime(Date.now() + 31000);
	fetch.mockResolvedValue(new Response("{}", { status: 201 }));
	expect((await send()).status).toBe(201);
	expect(fetch).toHaveBeenCalledTimes(11);
});
