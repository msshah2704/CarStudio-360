// Each password check needs 64 MiB on the shared free demo instance.
// Keep both API versions in the same lane, before the gateway starts its deadline.
export function createAuthQueue(waitMs = 11000) {
	let busy = false;
	const waiting = new Set();
	function release() {
		busy = false;
		waiting.values().next().value?.();
	}
	return async function admit(req, res) {
		if (req.method !== "POST") return true;
		const path = URL.parse(req.url, "http://localhost")?.pathname;
		if (!path) return false;
		if (path === "/api/v1/auth/logout") return true;
		if (!/^\/api\/(?:v1\/)?auth\//.test(path)) return true;
		function acquire() {
			busy = true;
			res.once("close", release);
			return true;
		}
		if (!busy) return acquire();
		if (waiting.size >= 2 || !/\/(login|customer)$/.test(path)) return false;
		return new Promise((resolve) => {
			function finish(grant) {
				waiting.delete(next);
				clearTimeout(timer);
				res.off("close", cancel);
				resolve(grant && acquire());
			}
			const next = () => finish(true);
			const cancel = () => finish(false);
			const timer = setTimeout(cancel, waitMs);
			res.once("close", cancel);
			waiting.add(next);
		});
	};
}
