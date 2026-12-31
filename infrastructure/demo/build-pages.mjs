// Build anonymous page templates from the running production release, never a browser session.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const site = "https://carstudio-360.pages.dev";
const root = fileURLToPath(new URL("../../", import.meta.url));
await mkdir(root + ".local", { recursive: true });
const out = await mkdtemp(root + ".local/pages-");
await cp(root + "infrastructure/demo/pages", out, { recursive: true });
await cp(root + "apps/web/public", out, {
	recursive: true,
	filter: (p) => !p.split("/").at(-1).startsWith("."),
});
const assets = new Set();
async function load(path, headers = {}) {
	const response = await fetch(site + path, {
		redirect: "error",
		headers: { ...headers, "x-showroom-origin": "1" },
		signal: AbortSignal.timeout(60000),
	});
	assert.equal(response.status, 200, path);
	assert(
		!response.headers.has("set-cookie") &&
			!response.headers.has("x-showroom-edge"),
		path,
	);
	return response;
}
await mkdir(out + "/_guest");
for (const key of [
	"home",
	"about",
	"showroom",
	"gallery",
	"reviews",
	"contact",
	"demo",
]) {
	const path = key === "home" ? "/" : "/" + key;
	const response = await load(path, { accept: "text/html" });
	const html = await response.text();
	const policy = response.headers.get("content-security-policy");
	const nonce = policy?.match(/'nonce-([\w+/=-]+)'/)?.[1];
	assert(
		nonce &&
			html.includes('nonce="' + nonce + '"') &&
			html.includes("MONSTER THE CAR WORLD") &&
			!html.includes("__Host-studio="),
		path,
	);
	for (const match of html.matchAll(
		/static\/(?:chunks|css|media)\/[a-zA-Z0-9_./%-]+\.(?:js|css|woff2)/g,
	)) {
		assert(!match[0].includes(".."));
		assets.add("/_next/" + match[0]);
	}
	await writeFile(
		out + "/_guest/" + key + ".json",
		JSON.stringify({ html, nonce, policy }),
	);
}
for (const path of assets) {
	// Statically imported car images are referenced inside JS, not in the first HTML.
	if (path.startsWith("/_next/static/media/")) {
		const local = await readFile(
			root + "apps/web/.next/" + path.slice(7),
		).catch(() => null);
		if (local) {
			await mkdir(dirname(out + path), { recursive: true });
			await writeFile(out + path, local);
			continue;
		}
	}
	const response = await load(path);
	assert(!response.headers.get("content-type")?.includes("text/html"), path);
	await mkdir(dirname(out + path), { recursive: true });
	const bytes = Buffer.from(await response.arrayBuffer());
	if (/\.(js|css)$/.test(path)) {
		for (const match of bytes
			.toString()
			.matchAll(
				/static\/media\/[a-zA-Z0-9_-]+\.[a-f0-9]+\.(?:png|webp|jpe?g|woff2|svg)/g,
			))
			assets.add("/_next/" + match[0]);
	}
	await writeFile(out + path, bytes);
}
console.log("Guest pages built:", assets.size, "Next assets", out);
