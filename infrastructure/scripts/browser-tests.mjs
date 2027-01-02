// Browser tests require the original North/South memberships. Never reset a
// developer's working studio or reuse its credentials to recreate those fixtures.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "studio-e2e-"));
const password = randomBytes(32).toString("hex");
const env = {
	...process.env,
	POSTGRES_PASSWORD: password,
	MFA_KEY: randomBytes(32).toString("hex"),
	WEB_ORIGIN: "http://localhost:3000",
};
const docker = (...args) =>
	execFileSync("docker", args, { env, encoding: "utf8" }).trim();
function run(command, ...args) {
	execFileSync(command, args, { cwd: dir, env, stdio: "inherit" });
}
let container;
try {
	for (const folder of ["apps", "packages", "node_modules", "infrastructure"])
		symlinkSync(join(root, folder), join(dir, folder), "dir");
	container = docker(
		"run",
		"--rm",
		"-d",
		"--tmpfs",
		"/var/lib/postgresql/data",
		"-e",
		"POSTGRES_USER=studio",
		"-e",
		"POSTGRES_PASSWORD",
		"-p",
		"127.0.0.1::5432",
		"postgres:17-alpine",
	);
	const port = docker("port", container, "5432/tcp").match(
		/^127\.0\.0\.1:(\d+)$/,
	)?.[1];
	if (!port) throw Error("Missing local PostgreSQL port");
	env.DATABASE_URL = `postgresql://studio:${password}@127.0.0.1:${port}/studio`;
	writeFileSync(
		join(dir, ".env"),
		["DATABASE_URL", "MFA_KEY", "WEB_ORIGIN"]
			.map((k) => k + "=" + env[k])
			.join("\n"),
		{ mode: 0o600 },
	);
	docker(
		"exec",
		container,
		"sh",
		"-ec",
		"for i in $(seq 1 60); do pg_isready -h 127.0.0.1 -U studio && exit 0; sleep 1; done; exit 1",
	);
	const bin = (name) => join(root, "node_modules", ".bin", name);
	run(
		bin("prisma"),
		"migrate",
		"deploy",
		"--config",
		join(root, "prisma.config.ts"),
	);
	run(process.execPath, join(root, "infrastructure/scripts/services.mjs"));
	run(bin("tsx"), "packages/db/seed.ts");
	run(
		bin("playwright"),
		"test",
		"--config",
		join(root, "playwright.config.ts"),
		...process.argv.slice(2),
	);
} finally {
	if (container) docker("stop", "--time", "2", container);
	rmSync(dir, { recursive: true, force: true });
}
