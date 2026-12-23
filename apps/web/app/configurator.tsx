import { Loading } from "./loading";
import { useEffect, useState, useRef } from "react";
import {
	ArrowLeft,
	Check,
	CarFront,
	Printer,
	Search,
	Plus,
	Minus,
	Expand,
	X,
} from "lucide-react";
import { pdf } from "./document-pdf";
import { today } from "./reports";
import { decimalValue } from "../../../packages/validation/operations";
import { api } from "./studio-api";
import { demoCars, demoExtras, sampleFit } from "./demo/garage";
import { usePhotoSpin } from "./photo-spin";
import { Spin, films, hasSheet } from "./car-spin";
import { Photo } from "./studio-photo";
type Car = (typeof demoCars)[number] &
	Partial<
		Record<
			| "seats"
			| "doors"
			| "body"
			| "fuel"
			| "drive"
			| "engine"
			| "transmission"
			| "interior"
			| "notes",
			string
		>
	>;
type Extra = {
	id: string;
	name: string;
	tags?: string;
	description?: string;
	image?: string;
	unit?: string;
	price: string;
	installation: string;
	category?: string;
	available?: boolean;
	kind: string;
};
const unique = (values: string[]) => Array.from(new Set(values));
const paise = (price: string) => {
	const [r, p = ""] = price.split(".");
	return BigInt(r) * BigInt(100) + BigInt(p.padEnd(2, "0"));
};
export function money(n: bigint) {
	return `₹${(n / BigInt(100)).toLocaleString("en-IN")}${n % BigInt(100) ? `.${String(n % BigInt(100)).padStart(2, "0")}` : ""}`;
}
const cost = (x: Extra) => paise(x.price) + paise(x.installation);
export function Configurator({
	demo = false,
	canOrder = false,
}: {
	demo?: boolean;
	canOrder?: boolean;
}) {
	const [cars, set] = useState<Car[]>(demo ? demoCars : []),
		[brand, choose] = useState(""),
		[car, pick] = useState<Car>(),
		[q, search] = useState(""),
		[error, report] = useState(false),
		[loading, load] = useState(!demo);
	useEffect(() => {
		if (demo) return;
		api("studio")
			.then(set)
			.catch(() => report(true))
			.finally(() => load(false));
	}, [demo]);
	const brands = unique(cars.map((c) => c.make));
	const models = cars.filter(
		(c, i) =>
			cars.findIndex((x) => x.make === c.make && x.model === c.model) === i,
	);
	const visible = models.filter(
		(c) =>
			(!brand || brand === c.make) &&
			`${c.make} ${c.model}`.toLowerCase().includes(q.trim().toLowerCase()),
	);
	const variants = cars.filter(
		(c) => c.make === car?.make && c.model === car.model,
	);
	function select(c: Car) {
		pick(c);
		choose(c.make);
		search("");
	}
	return (
		<div className="config">
			<div className="configTitle">
				<div>
					<h1>
						Vehicle <em>Configurator</em>
					</h1>
					<p>
						{car
							? "Select upgrades to build your estimate."
							: "Choose your car to see available upgrades."}
					</p>
				</div>
				<div className="steps">
					{["Brand", "Model", "Variant", "Customize"].map((s, i) => (
						<span
							key={s}
							className={car || i === 0 || (brand && i === 1) ? "lit" : ""}
						>
							<b>{car && i < 3 ? <Check size={15} /> : i + 1}</b>
							{s}
						</span>
					))}
				</div>
			</div>
			{!car ? (
				<>
					<div className="filterLine">
						<div className="choices">
							{["", ...brands].map((b) => (
								<button
									key={b || "all"}
									type="button"
									aria-pressed={brand === b}
									onClick={() => choose(b)}
								>
									{b || "All brands"}
								</button>
							))}
						</div>
						<label className="lookup">
							<Search size={17} />
							<input
								type="search"
								placeholder="Find a car model"
								aria-label="Search models"
								value={q}
								onChange={(e) => search(e.target.value)}
							/>
						</label>
					</div>
					<div className="models">
						{visible.map((c) => (
							<button
								type="button"
								className="model"
								key={c.id}
								onClick={() => select(c)}
							>
								<Photo image={c.image} name={c.model} />
								<span>
									<span>
										<small>{c.make}</small>
										{c.model}
									</span>
									<b>↗</b>
								</span>
							</button>
						))}
					</div>
					{!visible.length &&
						(loading ? (
							<Loading>Loading models…</Loading>
						) : (
							<p className="emptyState" role={error ? "alert" : "status"}>
								{error
									? "Unable to load vehicles. Refresh to retry."
									: models.length
										? "No matching models."
										: "No active vehicles in this studio."}
							</p>
						))}
				</>
			) : (
				<div className="buildGrid">
					<div className="vehicleControls panel">
						<button
							type="button"
							className="back"
							onClick={() => {
								pick(undefined);
								choose("");
							}}
						>
							<ArrowLeft size={16} />
							All models
						</button>
						<section>
							<h3>
								<b>1</b> Select brand
							</h3>
							<div className="choices">
								{brands.map((b) => (
									<button
										type="button"
										key={b}
										aria-pressed={car.make === b}
										onClick={() => {
											const next = cars.find((x) => x.make === b);
											if (next) select(next);
										}}
									>
										{b}
									</button>
								))}
							</div>
						</section>
						<section>
							<h3>
								<b>2</b> Select model
							</h3>
							<div className="choices">
								{models
									.filter((c) => c.make === car.make)
									.map((c) => (
										<button
											type="button"
											key={c.id}
											aria-pressed={car.model === c.model}
											onClick={() => select(c)}
										>
											{c.model}
										</button>
									))}
							</div>
						</section>
						<section>
							<h3>
								<b>3</b> Variant &amp; details
							</h3>
							<label>
								Model year
								<select
									value={car.year}
									onChange={(e) => {
										const next = variants.find(
											(v) => v.year === e.target.value,
										);
										if (next) select(next);
									}}
								>
									{unique(variants.map((v) => v.year)).map((v) => (
										<option key={v}>{v}</option>
									))}
								</select>
							</label>
							<div className="choices">
								{variants
									.filter((v) => v.year === car.year)
									.map((v) => (
										<button
											type="button"
											key={v.id}
											aria-pressed={car.id === v.id}
											onClick={() => select(v)}
										>
											{[
												v.variant,
												v.colour,
												v.generation === "Sample" ? "" : v.generation,
												v.body,
												v.doors && `${v.doors} doors`,
												v.seats && `${v.seats} seats`,
												v.engine,
												v.fuel,
												v.transmission,
												v.drive,
												v.interior,
											]
												.filter(Boolean)
												.join(" · ")}
										</button>
									))}
							</div>
						</section>
						{car.notes && <p>{car.notes}</p>}
						<p>Changing vehicles clears selected upgrades.</p>
					</div>
					<Build
						canOrder={canOrder && !demo}
						car={car}
						key={car.id}
						demo={demo}
					/>
				</div>
			)}
			<p className="disclaimer">
				{demo ? "Demo collection · " : ""}Sample imagery and fitment are
				illustrative. Confirm fit, stock and final pricing with the studio
				before installation.
			</p>
		</div>
	);
}
function Build({
	car,
	demo,
	canOrder,
}: {
	car: Car;
	demo: boolean;
	canOrder: boolean;
}) {
	const [receipt, confirmOrder] = useState("");
	const [items, list] = useState<Extra[]>([]),
		[counts, set] = useState<Record<string, number>>({}),
		[category, filter] = useState(""),
		[query, search] = useState(""),
		[status, report] = useState("Loading upgrades…"),
		[angle, rotate] = useState(43),
		[lightsOn, setLightsOn] = useState(false),
		[photo, showPhoto] = useState(false),
		[film, setFilm] = useState("Rose violet"),
		[zoom, enlarge] = useState(false);
	const previewDialog = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		if (zoom) previewDialog.current?.showModal();
	}, [zoom]);
	useEffect(() => {
		if (demo) {
			list(demoExtras.filter((x) => sampleFit(x.id, car.image)));
			report("");
			return;
		}
		api(`studio?vehicle=${car.id}`)
			.then((rows) => {
				list(rows);
				report(rows.length ? "" : "No approved upgrades for this variant.");
			})
			.catch(() => report("Unable to load upgrades. Please retry."));
	}, [car, demo]);
	const selected = Object.keys(counts)
		.filter((id) => counts[id])
		.map((id) => items.find((x) => x.id === id))
		.filter((x): x is Extra => Boolean(x));
	const latest = (pattern: RegExp) =>
		[...selected]
			.reverse()
			.find((x) => pattern.test([x.category, x.name, x.tags].join(" ")));
	const wheel = latest(/alloy|\brims?\b|wheels?/i),
		lamp = latest(/head\s*lights?|headlamp|projector/i);
	const matches = (pattern: RegExp) =>
		selected.some((x) => pattern.test([x.category, x.name, x.tags].join(" ")));
	const ppf = matches(/\bppf\b|paint protection film/i);
	const layers = selected
		.filter((x) =>
			/alloy|rim|wheel|head\s*light|headlamp|projector|ceramic|ppf|paint protection film/i.test(
				[x.category, x.name, x.tags].join(" "),
			),
		)
		.map((x) => "item-" + encodeURIComponent(x.id));
	if (ppf && film !== "Clear")
		layers.unshift("film-" + film.toLowerCase().replaceAll(" ", "-"));
	const photos = usePhotoSpin(car.id, angle, layers);
	const preview = photo ? (
		<Photo name={car.model} image={car.image} />
	) : (
		<Spin
			images={photos}
			wheelImage={wheel?.image}
			lampImage={lamp?.image}
			lightsOn={Boolean(lamp && lightsOn)}
			model={car.model}
			body={car.body}
			colour={car.colour}
			angle={angle}
			rotate={rotate}
			film={ppf ? film : "Clear"}
			alloy={matches(/alloy|rim|wheel/i)}
			led={matches(/head\s*light|headlamp|projector/i)}
			ceramic={matches(/ceramic/i)}
		/>
	);
	const controls = (
		<div className="spinTools">
			<div className="choices">
				<button
					type="button"
					aria-pressed={!photo}
					onClick={() => {
						showPhoto(false);
						rotate(43);
					}}
				>
					360°
				</button>
				{Object.entries({ Front: 0, Side: 90, Rear: 180 }).map(
					([label, value]) => (
						<button
							type="button"
							key={label}
							onClick={() => {
								showPhoto(false);
								rotate(value);
							}}
						>
							{label}
						</button>
					),
				)}
				<button
					type="button"
					aria-pressed={photo}
					onClick={() => showPhoto(true)}
				>
					Photo
				</button>
				{lamp && !photo && !photos && hasSheet(car.model) && (
					<button
						type="button"
						aria-label="Headlights"
						aria-pressed={lightsOn}
						onClick={() => {
							if (!lightsOn) rotate(0);
							setLightsOn(!lightsOn);
						}}
					>
						Lights {lightsOn ? "on" : "off"}
					</button>
				)}
			</div>
			{!photo && (
				<>
					<input
						type="range"
						min="0"
						max="360"
						value={((angle % 360) + 360) % 360}
						aria-label="Rotate car"
						onChange={(e) => rotate(+e.target.value)}
					/>
					<p>
						Drag to rotate ·{" "}
						{photos
							? "Vehicle photos"
							: hasSheet(car.model)
								? "AI preview · latest selected designs · approximate fit"
								: "Illustrative exterior"}
					</p>
				</>
			)}
			{ppf && (
				<label>
					PPF finish · preview only
					<select
						value={film}
						onChange={(e) => {
							setFilm(e.target.value);
							showPhoto(false);
						}}
					>
						{Object.keys(films).map((f) => (
							<option key={f}>{f}</option>
						))}
					</select>
				</label>
			)}
		</div>
	);
	const total = selected.reduce(
		(sum, x) => sum + cost(x) * BigInt(counts[x.id]),
		BigInt(0),
	);
	const visible = items.filter(
		(x) =>
			(!category || x.category === category) &&
			[x.name, x.description, x.category, x.tags]
				.join(" ")
				.toLowerCase()
				.includes(query.toLowerCase()),
	);
	function change(x: Extra, d: number) {
		if (lamp?.id === x.id && d < 0 && counts[x.id] === 1) setLightsOn(false);
		confirmOrder("");
		showPhoto(false);
		if (d > 0 && !counts[x.id]) {
			rotate(43);
			if (/ppf|paint protection film/i.test(x.name))
				setFilm(
					Object.keys(films).find((k) =>
						x.name.toLowerCase().includes(k.toLowerCase()),
					) || "Rose violet",
				);
		}
		set((old) => {
			const next = { ...old };
			const n = Math.min(99, Math.max(0, (old[x.id] || 0) + d));
			if (n) next[x.id] = n;
			else delete next[x.id];
			return next;
		});
	}
	return (
		<>
			<div className="vehicleView panel">
				<div className="vehicleName">
					<small>
						<CarFront size={17} />
						{car.make} / {car.year}
					</small>
					<h2>
						{car.model} <em>{car.variant}</em>
					</h2>
				</div>
				<button
					type="button"
					className="zoom"
					aria-label="Enlarge car"
					onClick={() => enlarge(true)}
				>
					<Expand size={18} />
				</button>
				<div>
					{preview}
					{controls}
				</div>
				<div className="carMeta">
					<span>
						{car.make} {car.model}
					</span>
					<span>
						{car.variant} · {car.year} · {car.colour}
					</span>
				</div>
				{zoom && (
					<dialog
						ref={previewDialog}
						aria-label="Enlarged vehicle preview"
						onClose={() => enlarge(false)}
						className="spinOverlay"
					>
						<div>
							<button
								className="zoom"
								type="button"
								aria-label="Close preview"
								onClick={() => previewDialog.current?.close()}
							>
								<X />
							</button>
							{preview}
							{controls}
						</div>
					</dialog>
				)}
			</div>
			<div className="extras panel">
				<h2>
					Customize your <em>{car.model}</em>
				</h2>
				<div className="choices">
					{[
						"",
						...unique(items.map((x) => x.category || "").filter(Boolean)),
					].map((c) => (
						<button
							type="button"
							key={c || "All"}
							aria-pressed={category === c}
							onClick={() => filter(c)}
						>
							{c || `All (${items.length})`}
						</button>
					))}
				</div>
				<label className="lookup">
					<Search size={17} />
					<input
						placeholder="Search upgrades"
						aria-label="Search upgrades"
						value={query}
						onChange={(e) => search(e.target.value)}
					/>
				</label>
				<div className="options">
					{visible.map((x) => (
						<div key={x.id} className={counts[x.id] ? "extra chosen" : "extra"}>
							<Photo image={x.image} name={x.name} />
							<div>
								<h4>{x.name}</h4>
								<p>{x.description}</p>
								<span>
									{x.kind === "sku"
										? x.available === undefined
											? "Check stock"
											: x.available
												? "In stock"
												: "Out of stock"
										: "Service"}
									{x.unit ? ` · ${x.unit}` : ""}
									{paise(x.installation) > BigInt(0)
										? " · Includes installation"
										: ""}
								</span>
							</div>
							<div className="add">
								<b>{money(cost(x))}</b>
								{counts[x.id] ? (
									<div>
										<button
											type="button"
											aria-label={`Remove one ${x.name}`}
											onClick={() => change(x, -1)}
										>
											<Minus size={13} />
										</button>
										{counts[x.id]}
										<button
											type="button"
											aria-label={`Add one ${x.name}`}
											onClick={() => change(x, 1)}
											disabled={counts[x.id] >= 99}
										>
											<Plus size={13} />
										</button>
									</div>
								) : (
									<button
										type="button"
										aria-label={`Add ${x.name}`}
										disabled={x.available === false}
										onClick={() => change(x, 1)}
									>
										+ Add
									</button>
								)}
							</div>
						</div>
					))}
					{!visible.length && (
						<p role="status">{status || "No matching upgrades."}</p>
					)}
				</div>
			</div>
			<div className="estimate panel">
				<div>
					<h3>Selected upgrades ({selected.length})</h3>
					<div className="choices">
						{selected.map((x) => (
							<button
								type="button"
								key={x.id}
								onClick={() => set({ ...counts, [x.id]: 0 })}
							>
								{x.name}
								{ppf && /ppf|paint protection film/i.test(x.name)
									? ` · ${film}`
									: ""}{" "}
								× {counts[x.id]} · {money(cost(x) * BigInt(counts[x.id]))}{" "}
								<X size={13} />
							</button>
						))}
					</div>
				</div>
				<div>
					Estimated total<h2>{money(total)}</h2>
				</div>
				<button
					type="button"
					disabled={!selected.length}
					onClick={() =>
						pdf(
							{
								kind: "configuration",
								vehicle: [
									car.make,
									car.model,
									car.variant,
									car.year,
									car.colour,
								]
									.filter(Boolean)
									.join(" "),
								day: today(),
								lines: selected.map((x) => ({
									name:
										x.name +
										(/ppf|paint protection film/i.test(x.name)
											? " · " + film
											: ""),
									category: x.category ?? "",
									price: decimalValue(cost(x)),
									quantity: counts[x.id],
									tax: "0",
									warranty:
										paise(x.installation) > BigInt(0)
											? "Includes installation " +
												money(paise(x.installation)) +
												" per unit"
											: "",
								})),
							},
							[],
						)
					}
				>
					<Printer size={16} />
					Download configuration PDF
				</button>
				{receipt && !selected.length && <p role="status">{receipt}</p>}
				{canOrder && selected.length > 0 && (
					<PlaceOrder
						vehicle={[car.make, car.model, car.variant, car.year, car.colour]
							.filter(Boolean)
							.join(" ")}
						items={selected.map((x) => ({
							name:
								x.name +
								(/ppf|paint protection film/i.test(x.name) ? " · " + film : ""),
							quantity: counts[x.id],
						}))}
						clear={(message) => {
							set({});
							confirmOrder(message);
						}}
					/>
				)}
			</div>
		</>
	);
}

function PlaceOrder({
	vehicle,
	items,
	clear,
}: {
	vehicle: string;
	items: { name: string; quantity: number }[];
	clear: (message: string) => void;
}) {
	const [customers, load] =
			useState<{ id: string; name: string; code: string }[]>(),
		[person, pick] = useState(""),
		[busy, lock] = useState(false),
		[error, report] = useState("");
	const customer = customers?.find((c) => c.id === person);
	async function run() {
		if (busy) return;
		report("");
		lock(true);
		try {
			if (!customers) {
				load(await api("staff/order-customers"));
				return;
			}
			if (
				!customer ||
				!window.confirm(
					"Place a work order for " +
						customer.name +
						" (" +
						customer.code +
						")?\n" +
						vehicle +
						"\n" +
						items.map((i) => i.name + " × " + i.quantity).join("\n"),
				)
			)
				return;
			const order = await api("staff/orders", { person, vehicle, items });
			clear(
				"Work order " +
					order.id.slice(0, 8) +
					" placed for " +
					customer.name +
					". Billing is pending.",
			);
		} catch (e) {
			report(
				String(e).includes("403")
					? "Access denied. Check your order permission."
					: "Could not confirm the order. Check Jobs before retrying.",
			);
		} finally {
			lock(false);
		}
	}
	return (
		<div className="orderForCustomer">
			{customers && (
				<label>
					Customer
					<select
						disabled={busy}
						value={person}
						onChange={(e) => pick(e.target.value)}
					>
						<option value="">
							{customers.length ? "Select a customer" : "No active customers"}
						</option>
						{customers.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name} · {c.code}
							</option>
						))}
					</select>
				</label>
			)}
			<button
				type="button"
				disabled={busy || Boolean(customers && !customer)}
				onClick={run}
			>
				{busy
					? "Please wait…"
					: customers
						? "Place work order"
						: "Order for customer"}
			</button>
			{error && <p role="alert">{error}</p>}
		</div>
	);
}
