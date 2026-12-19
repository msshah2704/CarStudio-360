import { randomBytes } from "node:crypto";
// Optional bounded OTLP/HTTP JSON export. No raw routes, bodies or user data.
const endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
let active = 0;
export function trace(service: string, requestId: string, parent?: string) {
	const traceId = requestId.replaceAll("-", "");
	const spanId = randomBytes(8).toString("hex");
	const started = Date.now();
	return {
		spanId,
		finish(status: number) {
			if (!endpoint || active >= 4 || !/^([a-f0-9]{32})$/.test(traceId)) return;
			const span = {
				traceId,
				spanId,
				parentSpanId: parent,
				name: `${service}.http`,
				kind: 2,
				startTimeUnixNano: `${String(started)}000000`,
				endTimeUnixNano: `${String(Date.now())}000000`,
				status: { code: status >= 500 ? 2 : 0 },
			};
			const payload = {
				resourceSpans: [
					{
						resource: {
							attributes: [
								{ key: "service.name", value: { stringValue: service } },
							],
						},
						scopeSpans: [{ scope: { name: "carstudio" }, spans: [span] }],
					},
				],
			};
			active++;
			void fetch(endpoint, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
				redirect: "error",
				signal: AbortSignal.timeout(800),
			})
				.then((res) => res.body?.cancel())
				.catch(() => {})
				.finally(() => {
					active--;
				});
		},
	};
}
