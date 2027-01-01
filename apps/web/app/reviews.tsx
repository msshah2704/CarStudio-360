"use client";
import Image from "next/image";
import { type FormEvent, useEffect, useState } from "react";
import { cents, rupees } from "../../../packages/validation/operations";
import { compress } from "./compress";
import { CustomerInvoices } from "./customer-invoices";
import { Loading } from "./loading";
import { Inbox, Quotes } from "./showroom";
import { api } from "./studio-api";
import "./reviews.css";

type Media = { kind: string; data: string };
type Review = {
	id: string;
	invoice: string;
	number: string;
	day: string;
	job: string;
	jobDay: string;
	service: string;
	rating: number;
	description: string;
	placement: string;
	created: string;
	customer: string;
	vehicle: string;
	staff: string;
	total: string;
	attachments: number;
	name: string;
};
type Details = {
	name: string;
	email: string;
	mobile: string;
	address: string;
	vehicles: Record<string, string>[];
};
function useData<T>(path: string) {
	const [data, set] = useState<T>(),
		[failed, fail] = useState(false),
		[version, bump] = useState(0);
	useEffect(() => {
		let active = true;
		if (version > 0) fail(false);
		api(path)
			.then((v) => {
				if (active) set(v);
			})
			.catch(() => {
				if (active) fail(true);
			});
		return () => {
			active = false;
		};
	}, [path, version]);
	return { data, failed, reload: () => bump(version + 1) };
}
function DetailsPanel() {
	const { data: d, failed, reload } = useData<Details>("customer/details");
	if (failed)
		return (
			<button type="button" onClick={reload}>
				Retry loading details
			</button>
		);
	if (!d) return <Loading>Loading details…</Loading>;
	return (
		<section className="panel accountDetails">
			<h2>{d.name}</h2>
			<dl>
				{Object.entries({
					Email: d.email,
					Phone: d.mobile,
					Address: d.address,
				}).map(([k, v]) => (
					<div key={k}>
						<dt>{k}</dt>
						<dd>{v || "Not provided"}</dd>
					</div>
				))}
			</dl>
			<h3>Registered vehicles</h3>
			{d.vehicles?.length ? (
				d.vehicles.map((v) => (
					<p key={v.registration}>
						<strong>{v.registration}</strong> ·{" "}
						{[v.make, v.model, v.variant, v.year, v.colour]
							.filter(Boolean)
							.join(" ")}
					</p>
				))
			) : (
				<p>No registered vehicles yet.</p>
			)}
		</section>
	);
}
export function CustomerAccount({
	quotes,
	alerts,
}: {
	quotes?: boolean;
	alerts?: boolean;
}) {
	const [tab, select] = useState(
		alerts && new URLSearchParams(location.search).get("section") === "inbox"
			? "Notifications"
			: quotes && new URLSearchParams(location.search).has("quote")
				? "Quotations"
				: "Customer details",
	);
	return (
		<div className="reviewArea">
			<div className="collectionCover">
				<small>My garage</small>
				<h1>Customer account</h1>
				<a className="cta" href="/showroom">
					Customize my car ↗
				</a>
			</div>
			<nav aria-label="Customer account">
				{[
					"Customer details",
					"Billing & invoices",
					"Reviews & feedback",
					...(quotes ? ["Quotations"] : []),
					...(alerts ? ["Notifications"] : []),
				].map((t) => (
					<button
						type="button"
						key={t}
						aria-pressed={tab === t}
						onClick={() => select(t)}
					>
						{t}
					</button>
				))}
			</nav>
			{tab === "Notifications" && alerts ? (
				<Inbox admin={false} customer alerts />
			) : tab === "Customer details" ? (
				<DetailsPanel />
			) : tab === "Quotations" ? (
				<Quotes customer />
			) : tab === "Billing & invoices" ? (
				<CustomerInvoices />
			) : (
				<Reviews mode="customer" />
			)}
		</div>
	);
}
function Attachments({ id, guest }: { id: string; guest: boolean }) {
	const [items, set] = useState<Media[]>(),
		[error, fail] = useState(false);
	if (!items)
		return (
			<button
				type="button"
				onClick={() =>
					api(guest ? "reviews/public-media" : "reviews/media", { id })
						.then(set)
						.catch(() => fail(true))
				}
			>
				{error ? "Retry media" : "View media"}
			</button>
		);
	return (
		<div className="reviewMedia">
			{items.map((m) => (
				<figure key={m.kind + m.data.slice(-40)}>
					{m.kind === "Video" ? (
						<video
							muted
							controls
							playsInline
							src={`data:video/mp4;base64,${m.data}`}
						/>
					) : (
						<Image
							unoptimized
							width={900}
							height={600}
							style={{ height: "auto" }}
							src={`data:image/jpeg;base64,${m.data}`}
							alt={m.kind}
						/>
					)}
					<figcaption>{m.kind}</figcaption>
				</figure>
			))}
		</div>
	);
}
// WebKit adds EXIF and Photoshop segments even to a fresh canvas export.
function cleanPhoto(encoded: string) {
	const raw = atob(encoded);
	let result = raw.slice(0, 2);
	for (let offset = 2; offset + 4 < raw.length; ) {
		const marker = raw.charCodeAt(offset + 1);
		if (marker === 0xda) return btoa(result + raw.slice(offset));
		const size = raw.charCodeAt(offset + 2) * 256 + raw.charCodeAt(offset + 3);
		if (raw.charCodeAt(offset) !== 255 || size < 2) break;
		if ((marker < 0xe1 || marker > 0xef) && marker !== 0xfe)
			result += raw.slice(offset, offset + 2 + size);
		offset += size + 2;
	}
	throw Error("Invalid canvas export");
}
async function encode(file: File, kind: string) {
	if (kind !== "Video") return { kind, data: cleanPhoto(await compress(file)) };
	if (file.type !== "video/mp4" || file.size > 3000000) throw Error();
	const data = await new Promise<string>((ok, no) => {
		const reader = new FileReader();
		reader.onload = () => ok(String(reader.result).split(",")[1]);
		reader.onerror = no;
		reader.readAsDataURL(file);
	});
	return { kind, data };
}
function Write({ invoice, reload }: { invoice: string; reload: () => void }) {
	const [rating, rate] = useState(0),
		[busy, lock] = useState(false),
		[error, fail] = useState("");
	async function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		lock(true);
		fail("");
		const form = new FormData(e.currentTarget);
		try {
			const media: Media[] = [];
			for (const [kind, file] of form)
				if (file instanceof File && file.size)
					media.push(await encode(file, kind));
			if (media.reduce((n, m) => n + m.data.length, 0) > 4000000) throw Error();
			await api("reviews", {
				invoice,
				rating,
				description: form.get("description"),
				displayName: form.get("displayName") || "Verified customer",
				media,
			});
			reload();
		} catch {
			fail(
				"Could not submit. Check the media type and size, then retry or refresh your account.",
			);
			lock(false);
		}
	}
	return (
		<details>
			<summary>Rate this job</summary>
			<form onSubmit={submit}>
				<fieldset>
					<legend>Rating</legend>
					{[1, 2, 3, 4, 5].map((n) => (
						<button
							type="button"
							className="ratingStar"
							key={n}
							aria-label={n + " stars"}
							aria-pressed={rating === n}
							onClick={() => rate(n)}
						>
							{n <= rating ? "★" : "☆"}
						</button>
					))}
				</fieldset>
				{rating > 0 &&
					(rating < 3 ? (
						<p>
							Internal feedback · Only you, assigned staff and administrators
							can see this.
						</p>
					) : (
						<>
							<p>
								Your review and media may be published after approval. Leave out
								contact details and cover number plates.
							</p>
							<label>
								Public display name
								<input
									name="displayName"
									required
									maxLength={48}
									defaultValue="Verified customer"
								/>
							</label>
						</>
					))}
				<label>
					Your experience
					<textarea required name="description" maxLength={2000} rows={4} />
				</label>
				<details>
					<summary>Add photos or video</summary>
					<p>
						JPEG, PNG or WebP up to 12 MB each before compression. MP4 video
						without location metadata. Combined upload limit 3 MB after
						compression.
					</p>
					<div className="reviewUploads">
						{["Photo", "Before", "After", "Video"].map((k) => (
							<label key={k}>
								{k}
								<input
									type="file"
									name={k}
									accept={
										k === "Video"
											? "video/mp4"
											: "image/jpeg,image/png,image/webp"
									}
								/>
							</label>
						))}
					</div>
				</details>
				{error && <p role="alert">{error}</p>}
				<button type="submit" disabled={!rating || busy}>
					{busy
						? "Submitting…"
						: rating && rating < 3
							? "Submit private feedback"
							: "Submit review"}
				</button>
			</form>
		</details>
	);
}
const choices = {
	private: "Keep private",
	home: "Homepage",
	reviews: "Reviews page",
	both: "Both pages",
};
function shortDate(day: string) {
	return new Date(day).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	});
}
function Placement({ row, reload }: { row: Review; reload: () => void }) {
	const [value, set] = useState(row.placement),
		[error, fail] = useState(false);
	return (
		<div className="reviewPlacement">
			<label>
				Public visibility
				<select value={value} onChange={(e) => set(e.target.value)}>
					{Object.entries(choices).map(([k, v]) => (
						<option key={k} value={k}>
							{v}
						</option>
					))}
				</select>
			</label>
			{value !== row.placement && (
				<button
					type="button"
					onClick={() => {
						fail(false);
						api("reviews/placement", { invoice: row.invoice, placement: value })
							.then(reload)
							.catch(() => fail(true));
					}}
				>
					{value === "private" ? "Unpublish" : "Approve and publish"}
				</button>
			)}
			{error && <p role="alert">Could not update visibility.</p>}
		</div>
	);
}
export function Reviews({
	mode,
}: {
	mode: "customer" | "admin" | "staff" | "home" | "public";
}) {
	const guest = mode === "home" || mode === "public",
		admin = mode === "admin";
	const { data, failed, reload } = useData<Review[]>(
		guest ? "reviews/" + mode : "reviews",
	);
	const [expanded, expand] = useState(false);
	const [filters, set] = useState<Record<string, string>>({});
	if (mode === "home" && (!data?.length || failed)) return null;
	if (failed)
		return (
			<p role="alert">
				Reviews unavailable.{" "}
				<button type="button" onClick={reload}>
					Retry
				</button>
			</p>
		);
	if (!data) return <Loading>Loading reviews…</Loading>;
	const rows = data.filter((r) =>
		Object.entries(filters).every(
			([key, value]) =>
				!value ||
				String(key === "date" ? r.created.slice(0, 10) : r[key as keyof Review])
					.toLowerCase()
					.includes(value.toLowerCase()),
		),
	);
	const update = (key: string, value: string) =>
		set({ ...filters, [key]: value });
	return (
		<section className={guest ? "reviewArea" : "reviewArea reviewDesk"}>
			{mode === "home" && <h2>What customers say</h2>}
			{!guest && (
				<div className="reviewToolbar">
					<b>
						{rows.length}{" "}
						{mode === "customer"
							? rows.length === 1
								? "job"
								: "jobs"
							: rows.length === 1
								? "submission"
								: "submissions"}
					</b>
					<span>
						{mode === "customer"
							? "Rate completed work or revisit your feedback."
							: admin
								? "Manage customer feedback and public visibility."
								: "Feedback on jobs you led or assisted with."}
					</span>
					{admin && Object.values(filters).some(Boolean) && (
						<button type="button" onClick={() => set({})}>
							Clear filters
						</button>
					)}
				</div>
			)}
			{admin && (
				<>
					<button
						className="filterToggle"
						type="button"
						aria-expanded={expanded}
						aria-controls="reviewFilters"
						onClick={() => expand(!expanded)}
					>
						{expanded ? "Hide filters" : "Filter reviews"}
					</button>
					<div
						id="reviewFilters"
						className="reviewFilters"
						data-open={expanded}
					>
						<label>
							Rating
							<select
								value={filters.rating || ""}
								onChange={(e) => update("rating", e.target.value)}
							>
								<option value="">All ratings</option>
								{[5, 4, 3, 2, 1].map((n) => (
									<option key={n} value={n}>
										{n} {n === 1 ? "star" : "stars"}
									</option>
								))}
							</select>
						</label>
						{Object.entries({
							customer: "Customer",
							staff: "Staff member",
							service: "Service",
							number: "Invoice",
							date: "Submission date",
						}).map(([k, v]) => (
							<label key={k}>
								{v}
								<input
									type={k === "date" ? "date" : "search"}
									placeholder={
										k === "number"
											? "Invoice number"
											: k === "service"
												? "Service name"
												: "Search by name"
									}
									value={filters[k] || ""}
									onChange={(e) => update(k, e.target.value)}
								/>
							</label>
						))}
					</div>
				</>
			)}
			{!rows.length && (
				<p>
					{mode === "customer"
						? "Completed jobs with invoices will appear here."
						: "No matching reviews yet."}
				</p>
			)}
			<div className={guest ? "testimonialGrid" : "reviewList"}>
				{rows.map((r) => (
					<article className="reviewCard" key={r.id || r.invoice}>
						<div className="reviewBody">
							<div className="reviewMeta">
								{r.rating ? (
									<span className="reviewScore">
										<span aria-hidden="true">
											{"★".repeat(r.rating)}
											{"☆".repeat(5 - r.rating)}
										</span>{" "}
										{r.rating}/5
									</span>
								) : null}
								{!guest && (
									<span
										className="reviewState"
										data-state={
											!r.rating
												? "new"
												: r.rating < 3
													? "internal"
													: r.placement === "private"
														? "private"
														: "live"
										}
									>
										{!r.rating
											? "Awaiting your rating"
											: r.rating < 3
												? "Internal feedback"
												: r.placement === "private"
													? "Private review"
													: "Published review"}
									</span>
								)}
								{!guest && (
									<time dateTime={r.created || r.day}>
										{shortDate(r.created || r.day)}
									</time>
								)}
							</div>
							{r.rating ? <p className="reviewQuote">{r.description}</p> : null}
							{guest ? (
								<>
									<b>{r.name}</b>
									<p>{r.service}</p>
								</>
							) : (
								<div className="reviewJob">
									<h3>{r.service}</h3>
									<div className="reviewRef">
										<span>Invoice {r.number}</span>
										<span>{shortDate(r.day)}</span>
										{admin && r.total && <b>{rupees(cents(r.total))}</b>}
									</div>
								</div>
							)}
							{r.attachments > 0 && <Attachments id={r.id} guest={guest} />}
							{!r.rating && <Write invoice={r.invoice} reload={reload} />}
						</div>
						{admin && (
							<div className="reviewSide">
								<dl>
									{Object.entries({
										Customer: r.customer,
										Vehicle: r.vehicle,
										Staff: r.staff,
										...(r.rating >= 3 ? { "Display name": r.name } : {}),
									}).map(([label, value]) => (
										<div key={label}>
											<dt>{label}</dt>
											<dd>{value || "—"}</dd>
										</div>
									))}
								</dl>
								<details>
									<summary>Job details</summary>
									<p>
										{shortDate(r.jobDay)} · {r.job}
									</p>
								</details>
								{r.rating >= 3 ? (
									<Placement row={r} reload={reload} />
								) : (
									<p>Private to the customer, assigned staff and admins.</p>
								)}
							</div>
						)}
					</article>
				))}
			</div>
		</section>
	);
}
