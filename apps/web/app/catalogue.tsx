import { useEffect, useState } from "react";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { Button } from "../../../packages/ui";
import {
	fields,
	names,
	kinds,
	type Kind,
	type Row,
} from "../../../packages/validation/catalogue";
import "./catalogue.css";
type Result = {
	rows: Row[];
	fit: Record<string, { price: string; status: string; reasons: string[] }>;
};
const title = (r: Row) =>
	[r.data.code, r.data.name, r.data.decision, r.data.evidence]
		.filter(Boolean)
		.join(" · ");
export default function Catalogue({
	permissions,
	showroom,
	back,
}: {
	permissions: string[];
	showroom: string;
	back: () => void;
}) {
	const [kind, select] = useState<Kind>("vehicle"),
		[vehicle, choose] = useState(""),
		[query, search] = useState("");
	const [result, set] = useState<Result>(),
		[editing, edit] = useState<Row | null>(),
		[archived, toggle] = useState(false);
	const [error, report] = useState(""),
		[busy, lock] = useState(false),
		[revision, reload] = useState(0);
	const write = permissions.includes("catalogue.write");
	useEffect(() => {
		let live = true;
		set(undefined);
		fetch(`/api/catalogue?vehicle=${vehicle}`, { cache: "no-store" })
			.then((res) => {
				if (!res.ok) throw Error();
				return res.json();
			})
			.then((data) => {
				if (live) set(data);
			})
			.catch(() => {
				if (live) report("Unable to load. Refresh and check your session.");
			});
		return () => {
			live = false;
		};
	}, [vehicle, revision]);
	async function submit(body: object) {
		report("");
		lock(true);
		try {
			const res = await fetch("/api/catalogue", {
				method: "POST",
				headers: { "Content-Type": "application/json", "X-Studio": "1" },
				body: JSON.stringify(body),
			});
			if (!res.ok) {
				report((await res.json()).message || "Check your entry");
				return;
			}
			edit(undefined);
			search("");
			reload((i) => i + 1);
		} catch {
			report("Connection failed. Refresh before retrying.");
		} finally {
			lock(false);
		}
	}
	const rows = result?.rows ?? [];
	const active = rows.filter((r) => !r.archived);
	const list = rows.filter(
		(r) =>
			r.kind === kind &&
			r.archived === archived &&
			Object.values(r.data)
				.join(" ")
				.toLowerCase()
				.includes(query.toLowerCase()),
	);
	const ref = (id: string) => rows.find((r) => r.id === id)?.data.name ?? id;
	return (
		<div className="catalog">
			<header>
				<Button onClick={back}>
					<ArrowLeft size={18} /> Staff portal
				</Button>
				<small>{showroom}</small>
			</header>
			<h1>Catalogue</h1>
			<nav>
				{kinds.map((k) => (
					<Button
						key={k}
						aria-pressed={kind === k}
						onClick={() => {
							select(k);
							edit(undefined);
							report("");
							search("");
							toggle(false);
						}}
					>
						{names[k]}
					</Button>
				))}
			</nav>
			<div className="tools">
				<label>
					<Search size={16} />{" "}
					<input
						type="search"
						aria-label="Search catalogue"
						placeholder="Search records"
						value={query}
						onChange={(e) => search(e.target.value)}
					/>
				</label>
				<select
					aria-label="Check vehicle fit"
					value={vehicle}
					onChange={(e) => choose(e.target.value)}
				>
					<option value="">Check vehicle fit</option>
					{active
						.filter((r) => r.kind === "vehicle")
						.map((r) => (
							<option key={r.id} value={r.id}>
								{title(r)}
							</option>
						))}
				</select>
				<Button
					aria-pressed={archived}
					onClick={() => {
						toggle(!archived);
						edit(undefined);
					}}
				>
					{archived ? "Show active" : "Archived"}
				</Button>
				{write && !archived && (
					<Button
						className="primary"
						onClick={() => {
							edit(null);
							report("");
						}}
					>
						<Plus size={16} />
						Add record
					</Button>
				)}
			</div>
			{error && <p role="alert">{error}</p>}
			{editing !== undefined && (
				<form
					key={editing?.id ?? "new"}
					onSubmit={(e) => {
						e.preventDefault();
						submit({
							action: "save",
							kind,
							id: editing?.id,
							version: editing?.version,
							data: Object.fromEntries(new FormData(e.currentTarget)),
						});
					}}
				>
					<h2>
						{editing ? "Edit" : "New"} · {names[kind]}
					</h2>
					{kind === "fit" && (
						<p>
							Blank vehicle criteria match all vehicles. Add a condition to
							require review.
						</p>
					)}
					<div className="inputs">
						{Object.entries(fields[kind]).map(([key, f]) => (
							<label key={key} htmlFor={key}>
								{f.label}
								{f.optional ? " (optional)" : ""}
								{f.target || f.choices ? (
									<select
										id={key}
										name={key}
										required={!f.optional}
										defaultValue={editing?.data[key] ?? ""}
									>
										<option value="">Select</option>
										{f.choices?.map((v) => (
											<option key={v}>{v}</option>
										))}
										{active
											.filter(
												(r) =>
													f.target?.includes(r.kind) && r.id !== editing?.id,
											)
											.map((r) => (
												<option value={r.id} key={r.id}>
													{title(r)}
												</option>
											))}
									</select>
								) : (
									<input
										id={key}
										name={key}
										required={!f.optional}
										maxLength={250}
										readOnly={!!editing && ["code", "unit"].includes(key)}
										defaultValue={editing?.data[key]}
										pattern={f.pattern?.source}
									/>
								)}
							</label>
						))}
					</div>
					<Button disabled={busy} type="submit" className="primary">
						Save
					</Button>{" "}
					<Button onClick={() => edit(undefined)}>Cancel</Button>
				</form>
			)}
			<p role="status">{result ? `${list.length} records` : "Loading…"}</p>
			<div className="cards">
				{list.map((r) => {
					const f = result?.fit[r.id],
						d = r.data;
					return (
						<div className="card" key={r.id}>
							<small>{d.code ?? ref(d.parent)}</small>
							<h2>{d.name || d.decision || ref(d.vehicle)}</h2>
							{f && (
								<p>
									<b>{f.status}</b> · ₹{f.price} {f.reasons.join(" / ")}
								</p>
							)}
							{kind === "sku" && (
								<p>
									{r.quantity === null
										? "Opening count pending"
										: r.quantity +
											" " +
											d.unit +
											(Number(r.quantity) === 0
												? " · Out of stock"
												: Number(r.quantity) <= Number(d.minimum)
													? " · Low stock"
													: "")}
								</p>
							)}
							<details>
								<summary>Details · v{r.version}</summary>
								{Object.entries(d).map(([key, v]) => (
									<div key={key}>
										{fields[kind][key].label} —{" "}
										{fields[kind][key].target ? ref(v) : v}
									</div>
								))}
							</details>
							{!archived && write && (
								<>
									<Button
										onClick={() => {
											edit(r);
											report("");
											window.scrollTo(0, 0);
										}}
									>
										Edit
									</Button>{" "}
									<Button
										disabled={busy}
										onClick={() => {
											if (confirm("Archive this record?")) {
												if (vehicle === r.id) choose("");
												submit({
													action: "archive",
													id: r.id,
													version: r.version,
												});
											}
										}}
									>
										Archive
									</Button>
								</>
							)}
							{r.pending && (
								<div>
									<p>
										Submitted · {r.requested} {d.unit}
									</p>
									{!r.own &&
										permissions.includes("stock.open") &&
										[true, false].map((approve) => (
											<Button
												key={String(approve)}
												disabled={busy}
												onClick={() => {
													if (
														confirm(
															approve
																? "Approve this permanent opening count?"
																: "Reject this count?",
														)
													)
														submit({
															action: "review",
															id: r.id,
															version: r.version,
															request: r.pending,
															approve,
														});
												}}
											>
												{approve ? "Approve" : "Reject"}
											</Button>
										))}
								</div>
							)}
							{!r.pending &&
								permissions.includes("stock.count") &&
								!archived &&
								kind === "sku" &&
								r.quantity === null && (
									<form
										onSubmit={(e) => {
											e.preventDefault();
											if (
												confirm("Submit this count for independent approval?")
											)
												submit({
													action: "open",
													id: r.id,
													version: r.version,
													quantity: new FormData(e.currentTarget).get(
														"quantity",
													),
												});
										}}
									>
										<label>
											Opening quantity ({d.unit})
											<input required name="quantity" inputMode="decimal" />
										</label>
										<Button disabled={busy} type="submit">
											Submit count
										</Button>
									</form>
								)}
						</div>
					);
				})}
			</div>
		</div>
	);
}
