import { type NextRequest, NextResponse } from "next/server";

// Never accept the document nonce from a browser or a shared cache.
export function proxy(request: NextRequest) {
	const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
	const dev = process.env.NODE_ENV === "development";
	const policy = [
		"default-src 'self'",
		"worker-src 'self'",
		...(process.env.NEXT_PUBLIC_FIREBASE_APP_ID
			? [
					"connect-src 'self' https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com",
				]
			: []),
		`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob: https:",
		"media-src 'self' blob: data:",
		"frame-src https://www.google.com blob:",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	].join("; ");
	const headers = new Headers(request.headers);
	headers.set("Content-Security-Policy", policy);
	headers.set("x-nonce", nonce);
	const response = NextResponse.next({ request: { headers } });
	response.headers.set("Content-Security-Policy", policy);
	response.headers.set("Cache-Control", "private, no-store");
	return response;
}

export const config = {
	matcher: ["/((?!api/|_next/|generated/|spins/|favicon.ico).*)"],
};
