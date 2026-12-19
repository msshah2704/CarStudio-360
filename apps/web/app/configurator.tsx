import { useEffect, useState } from "react";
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
import { api } from "./studio-api";
import { demoCars, demoExtras, sampleFit } from "./demo/garage";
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
export function Configurator({ demo = false }: { demo?: boolean }) {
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
					{!visible.length && (
						<p role="status">
							{loading
								? "Loading models…"
								: error
									? "Unable to load vehicles. Refresh to retry."
									: models.length
										? "No matching models."
										: "No active vehicles in this studio."}
						</p>
					)}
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
						<h3>
							<b>3</b> Variant &amp; details
						</h3>
						<label>
							Model year
							<select
								value={car.year}
								onChange={(e) => {
									const next = variants.find((v) => v.year === e.target.value);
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
						{car.notes && <p>{car.notes}</p>}
						<p>Changing vehicles clears selected upgrades.</p>
					</div>
					<Build car={car} key={car.id} demo={demo} />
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
function Build({ car, demo }: { car: Car; demo: boolean }) {
	const [items, list] = useState<Extra[]>([]),
		[counts, set] = useState<Record<string, number>>({}),
		[category, filter] = useState(""),
		[query, search] = useState(""),
		[status, report] = useState("Loading upgrades…"),
		[zoom, enlarge] = useState(false);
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
	const selected = items.filter((x) => counts[x.id]);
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
		set((old) => ({
			...old,
			[x.id]: Math.min(99, Math.max(0, (old[x.id] || 0) + d)),
		}));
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
				<Photo name={car.model} image={car.image} />
				<div className="carMeta">
					<span>
						{car.make} {car.model}
					</span>
					<span>
						{car.variant} · {car.year} · {car.colour}
					</span>
				</div>
				{zoom && (
					<button
						className="largeCar"
						type="button"
						aria-label="Close preview"
						onClick={() => enlarge(false)}
					>
						<Photo name={car.model} image={car.image} />
						<X />
					</button>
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
								{x.name} × {counts[x.id]} ·{" "}
								{money(cost(x) * BigInt(counts[x.id]))} <X size={13} />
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
					onClick={() => window.print()}
				>
					<Printer size={16} />
					Print / Save PDF
				</button>
			</div>
		</>
	);
}
