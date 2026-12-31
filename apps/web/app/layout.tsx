import "./style.css";
import "./showroom.css";
import "./header.css";
import { DriveLoader } from "./drive-loader";
import { BrandingProvider } from "./branding";
import { cookies } from "next/headers";
import { cache } from "react";
import { defaults, displayBrand, pendingBrand } from "./brand-data";
export const dynamic = "force-dynamic";
// Request-local only. Use the same gateway and session as the browser.
const readBrand = cache(async () => {
	const jar = await cookies();
	const session = jar.get("__Host-studio") ?? jar.get("studio");
	try {
		const response = await fetch(
			`${process.env.GATEWAY_URL ?? "http://127.0.0.1:3100"}/api/v1/branding`,
			{
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(1500),
				headers: session
					? { cookie: `${session.name}=${encodeURIComponent(session.value)}` }
					: {},
			},
		);
		if (!response.ok) return pendingBrand;
		const brand = await response.json();
		return Number.isInteger(brand?.version)
			? displayBrand(brand)
			: pendingBrand;
	} catch {
		return pendingBrand;
	}
});
export async function generateMetadata() {
	const brand = await readBrand();
	return { title: brand.name || defaults.name };
}
export default async function Root({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en">
			{/* Extensions such as Grammarly add body attributes before hydration. */}
			<body suppressHydrationWarning={process.env.NODE_ENV === "development"}>
				<BrandingProvider initial={await readBrand()}>
					<DriveLoader />
					{children}
				</BrandingProvider>
			</body>
		</html>
	);
}
