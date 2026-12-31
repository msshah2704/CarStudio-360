import {
	Phone,
	Mail,
	MessageCircle,
	MapPin,
	Clock,
	Maximize2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	type Content,
	type PageRecord,
	siteFields,
} from "../../../packages/validation/operations";
import { compress } from "./compress";
import { demoCars } from "./demo/garage";
import { api } from "./studio-api";
import { useBrand } from "./studio-name";
import { Photo } from "./studio-photo";
export type Live = { id: string; data: Content }[];
const tabs = { about: "About Us", contact: "Contact Us", gallery: "Gallery" };
type Tab = keyof typeof tabs;
const fields = {
	about: {
		title: "Page title",
		description: "Description",
		history: "Our history",
		mission: "Mission",
		vision: "Vision",
		showroom: "Showroom information",
		alt: "Banner alt text",
		seoTitle: "SEO title",
		seoDescription: "SEO description",
	},
	contact: {
		title: "Page title",
		mobile: "Mobile",
		secondary: "Secondary mobile",
		whatsapp: "WhatsApp with country code",
		email: "Email",
		alternate: "Alternate email",
		address: "Showroom address",
		coordinates: "Latitude, longitude",
		map: "Google Maps link",
		hours: "Opening hours",
		holidays: "Weekly holidays",
		instagram: "Instagram",
		facebook: "Facebook",
		youtube: "YouTube",
	},
	gallery: {
		title: "Image title",
		description: "Description",
		alt: "Alt text",
		category: "Category",
		position: "Display order",
	},
};
const source = (s: string) => (s ? `data:image/jpeg;base64,${s}` : "");
function sorted(rows: Live) {
	return rows
		.filter((r) => r.data.type === "image")
		.sort(
			(a, b) =>
				Number(b.data.featured) - Number(a.data.featured) ||
				a.data.position - b.data.position,
		);
}
function rich(s: string) {
	let offset = 0;
	return s.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((v) => {
		offset += v.length;
		return v.startsWith("**") ? (
			<b key={`${offset}-${v}`}>{v.slice(2, -2)}</b>
		) : v.startsWith("_") ? (
			<em key={`${offset}-${v}`}>{v.slice(1, -1)}</em>
		) : (
			v
		);
	});
}
export const sampleContact = siteFields.parse({
	type: "contact",
	title: "Contact Us",
	address: "Connaught Place, New Delhi, India",
	mobile: "+12025550142",
	whatsapp: "+12025550142",
	email: "studio@example.com",
	hours: "Monday – Saturday, 10 am – 7 pm",
	holidays: "Sunday",
});
export function StudioMap({ location }: { location: string }) {
	return (
		<iframe
			title="Studio location on Google Maps"
			loading="lazy"
			src={
				"https://www.google.com/maps?q=" +
				encodeURIComponent(location) +
				"&output=embed"
			}
			referrerPolicy="no-referrer-when-downgrade"
		/>
	);
}
export function ContactLinks({ contact: d }: { contact?: Content }) {
	if (!d) return null;
	return (
		<div className="choices contacts">
			{[...new Set([d.mobile, d.secondary])].filter(Boolean).map((n) => (
				<a key={n} href={`tel:${n}`}>
					<Phone aria-hidden="true" size={16} />
					{n}
				</a>
			))}
			{d.whatsapp && (
				<a href={`https://wa.me/${d.whatsapp.replace(/\D/g, "")}`}>
					<MessageCircle aria-hidden="true" size={16} /> WhatsApp ↗
				</a>
			)}
			{[...new Set([d.email, d.alternate])].filter(Boolean).map((n) => (
				<a key={n} href={`mailto:${n}`}>
					<Mail aria-hidden="true" size={16} />
					{n}
				</a>
			))}
		</div>
	);
}
export function StudioInfo({
	page,
	live,
	preview = false,
}: {
	page: Tab;
	live: Live;
	preview?: boolean;
}) {
	const brand = useBrand();
	const d =
		live.find((r) => r.id === page)?.data ??
		(page === "contact" ? sampleContact : undefined);
	const pictures = sorted(live);
	const [category, choose] = useState("");
	useEffect(() => {
		if (!preview && d?.seoTitle)
			document.title = brand.name + " · " + d.seoTitle;
		if (!preview && d?.seoDescription) {
			const tag = document.createElement("meta");
			tag.name = "description";
			tag.content = d.seoDescription;
			document.head.append(tag);
			return () => tag.remove();
		}
	}, [d, preview, brand.name]);
	const modal = useRef<HTMLDialogElement>(null);
	const [selected, select] = useState(0);
	const [viewing, view] = useState(false);
	if (page === "gallery") {
		const photos = pictures.length
			? pictures
					.filter((r) => !category || r.data.category === category)
					.map(({ id, data: x }) => ({
						id,
						image: source(x.image),
						alt: x.alt || x.title,
						title: x.title,
						category: x.category,
						description: x.description,
					}))
			: demoCars
					.filter((_, i) => i % 2 === 0)
					.map((c) => ({
						id: c.id,
						image: c.image,
						alt: c.model,
						title: c.make + " " + c.model,
						category: "",
						description: "",
					}));
		const current = photos[selected];
		function advance(step: number) {
			select((i) => (i + step + photos.length) % photos.length);
		}
		return (
			<>
				{preview ? (
					<>
						<h1>Gallery</h1>
						{!pictures.length && <p>Sample vehicle collection</p>}
					</>
				) : (
					<div className="collectionCover">
						<small>Studio photography</small>
						<h1>Gallery</h1>
						<p>
							{pictures.length
								? "Select a photo to see the details."
								: "Sample vehicle collection"}
						</p>
					</div>
				)}
				{pictures.length > 0 && (
					<div className="choices">
						{[
							"",
							...new Set(pictures.map((r) => r.data.category).filter(Boolean)),
						].map((x) => (
							<button
								key={x}
								type="button"
								aria-pressed={category === x}
								onClick={() => {
									choose(x);
									select(0);
								}}
							>
								{x || "All photos"}
							</button>
						))}
					</div>
				)}
				<div className="models">
					{photos.map((x, i) => (
						<div className="model" key={x.id}>
							<Photo image={x.image} name={x.alt} />
							<span>
								<span>
									{x.category && <small>{x.category}</small>}
									{x.title}
								</span>
							</span>
							{x.description && <p>{x.description}</p>}
							{!preview && (
								<button
									className="openPhoto"
									type="button"
									aria-label={"Enlarge " + x.title}
									onClick={() => {
										select(i);
										view(true);
										modal.current?.showModal();
									}}
								>
									<Maximize2 aria-hidden="true" size={17} />
								</button>
							)}
						</div>
					))}
				</div>
				{!preview && current && (
					<dialog
						ref={modal}
						onClose={() => view(false)}
						className="collectionViewer"
						aria-label="Gallery photo"
						onKeyDown={(e) => {
							if (e.key === "ArrowLeft") advance(-1);
							if (e.key === "ArrowRight") advance(1);
						}}
					>
						<div className="row">
							<small>
								{selected + 1} / {photos.length}
							</small>
							<button type="button" onClick={() => modal.current?.close()}>
								Close ×
							</button>
						</div>
						{viewing && (
							<Photo
								key={current.id}
								image={current.image}
								name={current.alt}
							/>
						)}
						<div className="row">
							<h2 aria-live="polite">{current.title}</h2>
							{photos.length > 1 && (
								<div className="choices">
									<button
										type="button"
										aria-label="Previous photo"
										onClick={() => advance(-1)}
									>
										←
									</button>
									<button
										type="button"
										aria-label="Next photo"
										onClick={() => advance(1)}
									>
										→
									</button>
								</div>
							)}
						</div>
						{current.description && <p>{current.description}</p>}
					</dialog>
				)}
			</>
		);
	}
	if (page === "about")
		return (
			<div
				className="hero story"
				style={
					d?.image
						? {
								backgroundImage: `linear-gradient(90deg,#090b0ef5, #090b0e55),url(${source(d.image)})`,
							}
						: undefined
				}
			>
				<small>{brand.name}</small>
				<h1>{d?.title || "About Us"}</h1>
				<p>
					{rich(
						d?.description ||
							"Choose your car, compare upgrades and bring your estimate to the studio to confirm fit, stock and installation costs.",
					)}
				</p>
				{(["history", "mission", "vision", "showroom"] as const).map(
					(k) =>
						d?.[k] && (
							<div key={k}>
								<h2>{fields.about[k]}</h2>
								<p>{rich(d[k])}</p>
							</div>
						),
				)}
				<Link href="/showroom" className="cta">
					Explore the showroom →
				</Link>
			</div>
		);
	const map =
		d?.map ||
		((d?.coordinates || d?.address) &&
			`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.coordinates || d.address)}`);
	return (
		<div className="panel story studioContact">
			<div>
				<small>{brand.name}</small>
				<h1>{d?.title || "Contact Us"}</h1>
				{d === sampleContact && <p>Sample contact details</p>}
				{d ? (
					<>
						<ContactLinks contact={d} />
						{!preview && d.address && (
							<h2>
								<MapPin aria-hidden="true" size={19} />
								Visit the studio
							</h2>
						)}
						<p>{d.address}</p>
						<p>
							{!preview && d.hours && (
								<strong>
									<Clock aria-hidden="true" size={17} /> Opening hours
									<br />
								</strong>
							)}
							{d.hours} {d.holidays && ` · Closed ${d.holidays}`}
						</p>
						<div className="choices">
							{map && (
								<a className="cta" href={map}>
									Google Maps ↗
								</a>
							)}
							{(["instagram", "facebook", "youtube"] as const).map(
								(k) =>
									d[k] && (
										<a key={k} href={d[k]}>
											{fields.contact[k]} ↗
										</a>
									),
							)}
						</div>
					</>
				) : (
					<p>
						Contact your studio representative for current opening hours and
						directions.
					</p>
				)}
			</div>
			{d && (d.coordinates || d.address) && (
				<StudioMap location={d.coordinates || d.address} />
			)}
		</div>
	);
}
export function SiteEditor() {
	const [rows, set] = useState<PageRecord[]>([]),
		[page, change] = useState<Tab>("about"),
		[current, edit] = useState<PageRecord>(),
		[busy, lock] = useState(true),
		[message, notify] = useState(""),
		[error, report] = useState(""),
		[preview, see] = useState(false);
	const open = useCallback(
		(tab: Tab, list: PageRecord[], selected?: PageRecord) => {
			change(tab);
			see(false);
			report("");
			notify("");
			edit(
				selected ||
					list.find((r) => r.id === tab) || {
						id: tab === "gallery" ? crypto.randomUUID() : tab,
						version: 0,
						published: null,
						draft: siteFields.parse({
							title: tab === "gallery" ? "New image" : tabs[tab],
							type: tab === "gallery" ? "image" : tab,
							position: list.length + 1,
						}),
					},
			);
		},
		[],
	);
	useEffect(() => {
		api("cms")
			.then((list) => {
				set(list);
				open("about", list);
			})
			.catch(() =>
				report("Website editor unavailable. Reopen Website content."),
			)
			.finally(() => lock(false));
	}, [open]);
	async function run(fn: () => Promise<void>) {
		lock(true);
		report("");
		notify("");
		try {
			await fn();
		} catch (e) {
			report(
				String(e) === "Error: 409"
					? "The content changed. Reopen Website content to refresh."
					: "Unable to save. Check phone numbers, email, HTTPS links and image size. Reload to check any uploads already saved.",
			);
		} finally {
			lock(false);
		}
	}
	function update(k: string, v: string | number | boolean) {
		if (current) edit({ ...current, draft: { ...current.draft, [k]: v } });
	}
	const photos = rows
		.filter((r) => r.draft.type === "image")
		.sort((a, b) => a.draft.position - b.draft.position);
	async function refresh(id?: string, msg = "Saved") {
		const list: PageRecord[] = await api("cms");
		set(list);
		open(
			page,
			list,
			list.find((x) => x.id === id),
		);
		notify(msg);
		window.dispatchEvent(new Event("site-updated"));
	}
	async function save(action: string) {
		if (
			!current ||
			(action === "delete" && !confirm("Remove this image from the gallery?"))
		)
			return;
		const { id, version, draft: data } = current;
		await api("cms", { action, id, version, data });
		await refresh(
			id,
			action === "publish"
				? "Published."
				: action === "save"
					? "Draft saved."
					: action === "delete"
						? "Image removed."
						: "Unpublished.",
		);
	}
	async function move(from: string, to: string) {
		const order = photos.slice();
		const a = order.findIndex((x) => x.id === from),
			b = order.findIndex((x) => x.id === to);
		if (a < 0 || b < 0 || a === b) return;
		order.splice(b, 0, ...order.splice(a, 1));
		await api("cms", {
			order: order.map((x) => ({ id: x.id, version: x.version })),
		});
		await refresh(current?.id, "Gallery order updated.");
	}
	return (
		<div className="panel ops">
			<div className="choices">
				{(Object.keys(tabs) as Tab[]).map((t) => (
					<button
						key={t}
						disabled={busy}
						type="button"
						aria-pressed={t === page}
						onClick={() => open(t, rows)}
					>
						{tabs[t]}
					</button>
				))}
			</div>
			{busy && <p role="status">Working…</p>}
			{error && <p role="alert">{error}</p>}
			{message && <p role="status">{message}</p>}
			{current && (
				<fieldset disabled={busy}>
					{page === "gallery" && (
						<>
							<label>
								Upload gallery images
								<input
									type="file"
									accept="image/jpeg,image/png,image/webp"
									multiple
									onChange={(e) => {
										const files = Array.from(e.target.files || []);
										e.target.value = "";
										run(async () => {
											let id = "";
											for (const [i, file] of files.entries()) {
												id = crypto.randomUUID();
												await api("cms", {
													id,
													version: 0,
													action: "save",
													data: {
														type: "image",
														title: file.name.slice(0, 150),
														image: await compress(file),
														position: photos.length + i + 1,
													},
												});
											}
											await refresh(
												id,
												"Uploaded as drafts. Select each image to publish.",
											);
										});
									}}
								/>
							</label>
							<p>Drag photos to reorder. Featured photos appear first.</p>
							<div className="thumbs">
								{photos.map((r) => (
									<button
										type="button"
										key={r.id}
										draggable
										onDragStart={(e) =>
											e.dataTransfer.setData("text/plain", r.id)
										}
										onDragOver={(e) => e.preventDefault()}
										onDrop={(e) => {
											e.preventDefault();
											const from = e.dataTransfer.getData("text/plain");
											run(() => move(from, r.id));
										}}
										className="quiet"
										aria-pressed={current.id === r.id}
										onClick={() => open(page, rows, r)}
									>
										<Photo image={source(r.draft.image)} name={r.draft.title} />
										{r.draft.title} · {r.published ? "Live" : "Draft"}
									</button>
								))}
							</div>
						</>
					)}
					{(page !== "gallery" || current.version > 0) && (
						<>
							<div className="row">
								<h2>{tabs[page]}</h2>
								<small>
									{current.published
										? "Published version online"
										: "Unpublished"}
								</small>
							</div>
							{page === "about" && (
								<p>
									Wrap text in **double stars** for bold or _underscores_ for
									italics.
								</p>
							)}
							<div className="fields">
								{page === "contact" && (
									<p className="wide">
										Publish to update the homepage and Contact Us page. The map
										uses coordinates first, then the showroom address. The
										Google Maps link overrides directions. Sample details appear
										until contact information is published.
									</p>
								)}
								{Object.entries(fields[page]).map(([k, name]) => {
									const val = String(current.draft[k as keyof Content] ?? "");
									const long = [
										"history",
										"mission",
										"vision",
										"description",
										"address",
									].includes(k);
									return (
										<label key={k} htmlFor={`cms-${k}`}>
											{name}
											{long ? (
												<textarea
													rows={4}
													id={`cms-${k}`}
													value={val}
													onChange={(e) => update(k, e.target.value)}
												/>
											) : (
												<input
													id={`cms-${k}`}
													value={val}
													type={k === "position" ? "number" : "text"}
													onChange={(e) =>
														update(
															k,
															k === "position"
																? Number(e.target.value)
																: e.target.value,
														)
													}
												/>
											)}
										</label>
									);
								})}
							</div>
							{page === "gallery" && (
								<label>
									<input
										type="checkbox"
										checked={current.draft.featured}
										onChange={(e) => update("featured", e.target.checked)}
									/>{" "}
									Featured
								</label>
							)}
							{page !== "contact" && (
								<>
									<label>
										{page === "about" ? "Banner image" : "Replace image"}
										<input
											type="file"
											accept="image/jpeg,image/png,image/webp"
											onChange={(e) => {
												const file = e.target.files?.[0];
												if (file)
													run(async () =>
														update("image", await compress(file)),
													);
											}}
										/>
									</label>
									{current.draft.image && (
										<div className="thumbs">
											<Photo
												image={source(current.draft.image)}
												name={current.draft.alt || current.draft.title}
											/>
											{page === "about" && (
												<button
													className="quiet"
													type="button"
													onClick={() => update("image", "")}
												>
													Remove banner
												</button>
											)}
										</div>
									)}
								</>
							)}
							<div className="choices">
								<button type="button" onClick={() => see(!preview)}>
									{preview ? "Close preview" : "Preview"}
								</button>
								{[
									"save",
									"publish",
									...(current.published ? ["unpublish"] : []),
									...(page === "gallery" ? ["delete"] : []),
								].map((a) => (
									<button
										key={a}
										type="button"
										aria-pressed={a === "publish"}
										onClick={() => run(() => save(a))}
									>
										{a === "save"
											? "Save draft"
											: a[0].toUpperCase() + a.slice(1)}
									</button>
								))}
							</div>
							{preview && siteFields.safeParse(current.draft).success && (
								<StudioInfo
									preview
									page={page}
									live={[{ id: current.id, data: current.draft }]}
								/>
							)}
						</>
					)}
				</fieldset>
			)}
		</div>
	);
}
