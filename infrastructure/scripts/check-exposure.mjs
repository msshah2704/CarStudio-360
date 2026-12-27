// Run after building. Report paths only, never credential contents.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { parseEnv } from "node:util";

const secrets = new Set();
const findings = new Set();
for (const file of readdirSync(".").filter(
	(f) => /^\.env($|\.)/.test(f) && f !== ".env.example",
)) {
	if (statSync(file).mode & 0o077) findings.add(file);
	const body = readFileSync(file, "utf8");
	for (const key of body.match(/[a-f0-9]{64}/gi) ?? []) secrets.add(key);
	if (file === ".env.seed") {
		for (const user of Object.values(JSON.parse(body))) {
			for (const value of [user.password, user.secret]) {
				if (typeof value === "string" && value.length >= 12) secrets.add(value);
			}
		}
		continue;
	}
	for (const [name, value] of Object.entries(parseEnv(body))) {
		if (/NEXT_PUBLIC_.*(PASSWORD|TOKEN|KEY|SECRET|DB|DATABASE)/i.test(name))
			findings.add(file);
		if (/PASSWORD|TOKEN|KEY|SECRET/i.test(name) && value.length >= 12)
			secrets.add(value);
		if (/^(postgres(ql)?|redis):/.test(value)) {
			const password = new URL(value).password;
			if (password) secrets.add(password);
		}
	}
}
const tracked = execFileSync("git", [
	"ls-files",
	"-z",
	"--cached",
	"--others",
	"--exclude-standard",
])
	.toString()
	.split("\0")
	.filter(Boolean);
const files = new Set(tracked);
for (const dir of ["apps/web/public", "apps/web/.next/static"]) {
	for (const relative of readdirSync(dir, { recursive: true }))
		files.add(dir + "/" + relative);
}
for (const file of files) {
	if (!statSync(file).isFile()) continue;
	if (
		/(^|\/)\.env($|\.)|\.(key|p12|pfx|pem|har|dump)$/i.test(file) &&
		file !== ".env.example"
	)
		findings.add(file);
	const data = readFileSync(file);
	if (Array.from(secrets).some((secret) => data.includes(secret)))
		findings.add(file);
	if (
		/BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|github_pat_[A-Za-z0-9_]{40}|AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{30}/.test(
			data.toString("latin1"),
		)
	)
		findings.add(file);
}
console.log("Exposure checks", files.size, "paths,", findings.size, "flagged");
for (const file of findings) console.error(file);
if (findings.size) process.exitCode = 1;
