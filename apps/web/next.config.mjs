export default {
	poweredByHeader: false,
	devIndicators: false,
	productionBrowserSourceMaps: false,
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{ key: "X-Frame-Options", value: "DENY" },
					{ key: "Referrer-Policy", value: "no-referrer" },
					{
						key: "Permissions-Policy",
						value: "camera=(), microphone=(), geolocation=()",
					},
					{ key: "Strict-Transport-Security", value: "max-age=31536000" },
				],
			},
			{
				source: "/:portal(admin|staff|customer)/:path*",
				headers: [
					{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
				],
			},
		];
	},
	async rewrites() {
		return [
			{
				source: "/api/:path*",
				destination: `${process.env.GATEWAY_URL ?? "http://127.0.0.1:3100"}/api/:path*`,
			},
		];
	},
};
