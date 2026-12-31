export async function api(path: string, data?: object) {
	const response = await fetch(`/api/v1/${path}`, {
		cache: "no-store",
		signal: AbortSignal.timeout(
			path === "auth/login" || path === "auth/customer" ? 18000 : 7500,
		),
		...(data
			? {
					method: "POST",
					headers: { "Content-Type": "application/json", "X-Studio": "1" },
					body: JSON.stringify(data),
				}
			: {}),
	});
	if (!response.ok) throw new Error(String(response.status));
	return response.json();
}
