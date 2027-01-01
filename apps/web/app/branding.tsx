"use client";
import Image from "next/image";
import { displayBrand } from "./brand-data";
import { Loading } from "./loading";
import {
	type CSSProperties,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { usePathname } from "next/navigation";
import { api } from "./studio-api";
import {
	defaults,
	InitialBrand,
	logoUrl,
	useBrand,
	refreshBrand,
	type Brand,
} from "./studio-name";
export function BrandingProvider({
	initial,
	children,
}: {
	initial: Brand;
	children: ReactNode;
}) {
	return (
		<InitialBrand.Provider value={initial}>
			<BrandHead />
			{children}
		</InitialBrand.Provider>
	);
}
function BrandHead() {
	const initial = useContext(InitialBrand);
	const brand = useBrand(),
		path = usePathname();
	useEffect(() => {
		const sync = () => {
			refreshBrand().catch(() => {});
		};
		if (initial.version < 0) sync();
		else refreshBrand(initial).catch(() => {});
		window.addEventListener("focus", sync);
		return () => window.removeEventListener("focus", sync);
	}, [initial]);
	useEffect(() => {
		if (brand.version < 0) return;
		const section = path.split("/")[1] || "Showroom";
		document.title =
			brand.name + " · " + section.charAt(0).toUpperCase() + section.slice(1);
		if (!brand.logo) return;
		const icon = document.createElement("link");
		icon.rel = "icon";
		icon.href = logoUrl(brand.logo);
		document.head.append(icon);
		return () => icon.remove();
	}, [brand.name, brand.logo, path, brand.version]);
	return null;
}
// Measure only blank black/transparent edges. Full-bleed marks retain their full height.
function measureLogo(image: HTMLImageElement) {
	const canvas = document.createElement("canvas");
	const context = canvas.getContext("2d");
	if (!context) return;
	const size = 160;
	canvas.width = canvas.height = size;
	context.drawImage(image, 0, 0, size, size);
	const pixels = context.getImageData(0, 0, size, size).data;
	function blankRows(start: number, step: number) {
		for (let row = 0; row < size / 4; row++) {
			const offset = (start + row * step) * size * 4;
			for (let i = offset; i < offset + size * 4; i += 4) {
				if (
					pixels[i + 3] > 8 &&
					Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 12
				)
					return Math.max(0, row - 3) / size;
			}
		}
		return 0;
	}
	image.style.setProperty("--blank-top", String(blankRows(0, 1)));
	image.style.setProperty("--blank-bottom", String(blankRows(size - 1, -1)));
}
function logoHeight(size: Brand["logoSize"]) {
	return typeof size === "number" ? size : size === "standard" ? 42 : 68;
}
export function Wordmark({ preview }: { preview?: Brand }) {
	const live = useBrand(),
		b = preview ?? live;
	const fallback =
		!preview && !b.logo && (b.version <= 0 || b.name === defaults.name);
	const showName =
		!fallback && (!b.logo || (!!b.name.trim() && b.showName !== false));
	return (
		<strong
			className="studioBrand"
			data-text={showName}
			style={{
				display: "inline-flex",
				alignItems: "center",
				gap: 10,
				fontStyle: "normal",
				letterSpacing: "-.025em",
				whiteSpace: "normal",
				lineHeight: 1.15,
			}}
		>
			{(b.logo || fallback) && (
				<Image
					width={220}
					height={72}
					unoptimized
					src={fallback ? "/monster-mark.png" : logoUrl(b.logo)}
					onLoad={(e) => measureLogo(e.currentTarget)}
					alt={showName ? "" : b.name.trim() || defaults.name}
					style={
						{
							"--logo-height":
								Math.min(
									160,
									Math.max(24, fallback ? 150 : logoHeight(b.logoSize) || 68),
								) + "px",
						} as CSSProperties
					}
				/>
			)}
			{showName && <span style={{ overflowWrap: "anywhere" }}>{b.name}</span>}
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
				set(data.version && !data.name ? data : displayBrand(data));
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
								Brand name (optional with logo)
								<input
									required={!draft.logo}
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
									onClick={() =>
										update({ logo: "", showName: true, logoSize: 68 })
									}
								>
									Remove logo
								</button>
							)}
						</div>
						<div>
							<label>
								Logo height (px)
								<input
									type="number"
									min={24}
									max={160}
									step={1}
									required
									disabled={!draft.logo}
									value={logoHeight(draft.logoSize) || ""}
									onChange={(e) => update({ logoSize: Number(e.target.value) })}
								/>
							</label>
							<label
								style={{
									display: "flex",
									alignItems: "center",
									gap: 8,
									marginTop: 16,
								}}
							>
								<input
									type="checkbox"
									checked={
										!draft.logo ||
										(!!draft.name.trim() && draft.showName !== false)
									}
									disabled={!draft.logo || !draft.name.trim()}
									onChange={(e) => update({ showName: e.target.checked })}
								/>
								Show brand name beside logo
							</label>
							<p>
								{draft.logo
									? "24–160 px. Leave the name blank for a logo only. The logo scales down on small screens."
									: "Upload a logo to enable these options."}
							</p>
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
						<button disabled={!draft.name.trim() && !draft.logo} type="submit">
							Save branding
						</button>
						<button
							type="button"
							className="quiet"
							onClick={() =>
								update({
									name: defaults.name,
									logo: "",
									logoSize: 68,
									showName: true,
								})
							}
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
