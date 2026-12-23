"use client";
import Image from "next/image";
import { Loading } from "./loading";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "./studio-api";
import {
	defaults,
	logoUrl,
	useBrand,
	refreshBrand,
	type Brand,
} from "./studio-name";
export function BrandHead() {
	const brand = useBrand(),
		path = usePathname();
	useEffect(() => {
		const sync = () => {
			refreshBrand().catch(() => {});
		};
		sync();
		window.addEventListener("focus", sync);
		return () => window.removeEventListener("focus", sync);
	}, []);
	useEffect(() => {
		const section = path.split("/")[1] || "Showroom";
		document.title =
			brand.name + " · " + section.charAt(0).toUpperCase() + section.slice(1);
		if (!brand.logo) return;
		const icon = document.createElement("link");
		icon.rel = "icon";
		icon.href = logoUrl(brand.logo);
		document.head.append(icon);
		return () => icon.remove();
	}, [brand.name, brand.logo, path]);
	return null;
}
export function Wordmark({ preview }: { preview?: Brand }) {
	const live = useBrand(),
		b = preview ?? live;
	if (!b.logo && b.name === defaults.name)
		return (
			<strong>
				<i /> CarStudio <em>360</em>
			</strong>
		);
	return (
		<strong
			style={{
				display: "inline-flex",
				alignItems: "center",
				gap: 10,
				maxWidth: "min(320px,49vw)",
				fontSize: "clamp(16px,1.6vw,24px)",
				fontStyle: "normal",
				letterSpacing: "-.025em",
				whiteSpace: "normal",
				lineHeight: 1.15,
			}}
		>
			{b.logo && (
				<Image
					width={46}
					height={42}
					unoptimized
					src={logoUrl(b.logo)}
					alt=""
					style={{ width: 46, height: 42, objectFit: "contain", flexShrink: 0 }}
				/>
			)}
			<span style={{ overflowWrap: "anywhere" }}>{b.name}</span>
		</strong>
	);
}
async function encode(file: File) {
	if (
		!["image/png", "image/webp", "image/jpeg"].includes(file.type) ||
		file.size > 12 * 1024 * 1024
	)
		throw Error("Choose a PNG, JPEG or WebP under 12 MB.");
	const bitmap = await createImageBitmap(file);
	try {
		const canvas = document.createElement("canvas"),
			g = canvas.getContext("2d");
		if (g)
			for (const size of [768, 512, 384, 256, 160, 112]) {
				const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
				canvas.width = Math.max(1, Math.round(bitmap.width * scale));
				canvas.height = Math.max(1, Math.round(bitmap.height * scale));
				g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
				const result = canvas.toDataURL("image/png").split(",")[1];
				if (result.length <= 88000) return result;
			}
		throw Error("Choose a simpler logo.");
	} finally {
		bitmap.close();
	}
}
export function Branding() {
	const [draft, set] = useState<Brand>(),
		[busy, lock] = useState(false),
		[message, report] = useState("");
	useEffect(() => {
		api("branding")
			.then((data) => {
				if (!Number.isInteger(data.version)) throw Error();
				set(data.version ? data : defaults);
			})
			.catch(() => report("Unable to load branding. Reopen this section."));
	}, []);
	if (!draft)
		return message ? (
			<p role="alert">{message}</p>
		) : (
			<Loading>Loading branding…</Loading>
		);
	function update(change: Partial<Brand>) {
		set((old) => old && { ...old, ...change });
		report("");
	}
	return (
		<section className="ops panel brandEditor">
			<h2>Brand identity</h2>
			<p>
				Shown on your showroom, sign-in pages, dashboards and newly downloaded
				documents.
			</p>
			<form
				onSubmit={async (event) => {
					event.preventDefault();
					lock(true);
					report("");
					try {
						const saved = await api("branding", {
							...draft,
							name: draft.name.trim(),
						});
						await refreshBrand(saved);
						set(saved);
						report("Branding saved.");
					} catch (e) {
						report(
							String(e) === "Error: 409"
								? "Another admin updated branding. Reopen this section to load their changes."
								: "Unable to save branding. Check your access and try again.",
						);
					} finally {
						lock(false);
					}
				}}
			>
				<fieldset disabled={busy}>
					<div className="fields">
						<div>
							<label>
								Brand name
								<input
									required
									maxLength={48}
									value={draft.name}
									onChange={(e) => update({ name: e.target.value })}
								/>
							</label>
							<label>
								Logo
								<input
									style={{ maxWidth: "100%" }}
									type="file"
									accept="image/png,image/jpeg,image/webp"
									onChange={async (e) => {
										const file = e.target.files?.[0];
										e.target.value = "";
										if (!file) return;
										lock(true);
										try {
											update({ logo: await encode(file) });
										} catch {
											report("Choose a valid PNG, JPEG or WebP under 12 MB.");
										} finally {
											lock(false);
										}
									}}
								/>
							</label>
							<p>A transparent PNG works best on dark backgrounds.</p>
							{draft.logo && (
								<button
									type="button"
									className="quiet"
									onClick={() => update({ logo: "" })}
								>
									Remove logo
								</button>
							)}
						</div>
						<div className="record">
							<p>Live preview</p>
							<div
								style={{
									background: "#101216",
									padding: "28px 12px",
									borderRadius: 10,
								}}
							>
								<Wordmark preview={draft} />
							</div>
						</div>
					</div>
					<div
						style={{
							display: "flex",
							gap: 10,
							flexWrap: "wrap",
							marginTop: 16,
						}}
					>
						<button disabled={!draft.name.trim()} type="submit">
							Save branding
						</button>
						<button
							type="button"
							className="quiet"
							onClick={() => update({ name: defaults.name, logo: "" })}
						>
							Restore defaults
						</button>
					</div>
				</fieldset>
				{message && <p role="status">{message}</p>}
			</form>
		</section>
	);
}
