import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import Portal from "../portal";

export default async function Page() {
	// Owner bootstrap is local only. Public administrators sign in via /staff.
	const host = (await headers()).get("host");
	const local =
		process.env.NODE_ENV === "development" ||
		process.env.WEB_ORIGIN === "http://localhost:3000";
	if (!local || !/^(localhost|127\.0\.0\.1):3000$/.test(host ?? "")) {
		const session = (await cookies()).get("__Host-studio")?.value;
		if (!session || !/^[a-f0-9]{64}$/.test(session)) notFound();
		const gateway = process.env.GATEWAY_URL ?? "http://127.0.0.1:3100";
		const allowed = await fetch(new URL("/api/v1/me", gateway), {
			headers: { cookie: `__Host-studio=${session}` },
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(4000),
		})
			.then(async (res) => {
				if (!res.ok) return false;
				const user = await res.json();
				return (
					user.role !== "Customer" &&
					user.permissions.includes("accounts.manage")
				);
			})
			.catch(() => false);
		if (!allowed) notFound();
	}
	return <Portal kind="admin" />;
}
