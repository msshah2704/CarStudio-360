import { defineConfig } from "@playwright/test";
export default defineConfig({
	testDir: "tests",
	testMatch: "**/*.spec.ts",
	workers: 1,
	use: {
		baseURL: "http://localhost:3000",
		channel: process.env.CI ? undefined : "chrome",
	},
	webServer: [
		{
			cwd: process.cwd(),
			command: "node infrastructure/scripts/backend.mjs",
			url: "http://127.0.0.1:3100/health/ready",
			timeout: 90000,
		},
		{
			env: { WEB_ORIGIN: "http://localhost:3000" },
			command: "pnpm --filter @studio/web exec next start -H localhost",
			url: "http://localhost:3000",
			timeout: 90000,
		},
	],
});
