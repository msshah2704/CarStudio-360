export default {
	async rewrites() {
		return [
			{
				source: "/api/:path*",
				destination: `${process.env.GATEWAY_URL ?? "http://127.0.0.1:3100"}/api/:path*`,
			},
		];
	},
};
