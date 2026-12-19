import { ports, type Service, type Principal } from "../../packages/contracts";
import type { Request } from "../../packages/runtime";
export type Reply = { status: number; body: unknown; cookie?: string | null };
export function failure(feature: string, code = "SERVICE_UNAVAILABLE"): Reply {
	return {
		status: 503,
		body: {
			feature,
			code,
			message: "This feature is temporarily unavailable.",
		},
	};
}
export class Channel {
	private active = 0;
	private until = 0;
	private samples: boolean[] = [];
	constructor(
		readonly name: Service,
		readonly url = process.env[`${name.toUpperCase()}_URL`] ??
			`http://127.0.0.1:${ports[name]}`,
		readonly key = process.env[`${name.toUpperCase()}_KEY`],
	) {
		if (!key?.match(/^[a-f0-9]{64}$/)) throw Error("Missing service key");
	}
	async call(
		req: Request,
		path: string,
		deadline: number,
		actor?: Principal,
	): Promise<Reply> {
		const reject = failure(this.name);
		if (
			Date.now() < this.until ||
			this.active >= 16 ||
			(this.until && this.active)
		)
			return reject;
		this.active++;
		let bad = true;
		const post = req.method === "POST" && path !== "internal/session";
		try {
			const headers: Record<string, string> = {
				"x-parent-span": String(req.headers["x-parent-span"] ?? ""),
				"x-context-expiry": String(deadline),
				"x-request-id": String(req.headers["x-request-id"]),
				authorization: `Bearer ${this.key}`,
				"content-type": "application/json",
			};
			if (this.name === "identity") {
				headers.cookie = req.headers.cookie ?? "";
				headers.origin = req.headers.origin ?? "";
				headers["x-studio"] = String(req.headers["x-studio"] ?? "");
			} else
				headers["x-actor"] = Buffer.from(JSON.stringify(actor)).toString(
					"base64url",
				);
			for (let attempt = 0; attempt < (post ? 1 : 2); attempt++) {
				const remaining = deadline - Date.now();
				if (remaining <= 0) return reject;
				try {
					const response = await fetch(`${this.url}/api/${path}`, {
						headers,
						method: post ? "POST" : "GET",
						body: post ? JSON.stringify(req.body) : undefined,
						redirect: "error",
						signal: AbortSignal.timeout(
							Math.min(remaining, post ? 4000 : 2000),
						),
					});
					const body = await response.json();
					if (response.status >= 500 && body.code !== "MAINTENANCE")
						return reject;
					bad = false;
					return {
						status: response.status,
						body,
						cookie: response.headers.get("set-cookie"),
					};
				} catch {
					if (post || attempt || deadline - Date.now() < 200) return reject;
					await new Promise((resolve) =>
						setTimeout(resolve, 30 + Math.random() * 70),
					);
				}
			}
			return reject;
		} finally {
			this.active--;
			if (this.until && !bad) {
				this.until = 0;
				this.samples = [];
			}
			this.samples.push(bad);
			if (this.samples.length > 10) this.samples.shift();
			if (
				bad &&
				(this.until ||
					(this.samples.filter(Boolean).length >= 5 &&
						this.samples.length === 10))
			)
				this.until = Date.now() + 30000;
		}
	}
}
