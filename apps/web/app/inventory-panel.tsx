import { type FormEvent, useCallback, useState, useEffect } from "react";
import { Pencil, Plus, Search, ArrowLeft } from "lucide-react";
import { type Row, units } from "../../../packages/validation/catalogue";
import { api } from "./studio-api";
import { Photo } from "./studio-photo";

import { compress } from "./compress";
import { label } from "./vehicles";
function FitTags({
	vehicles,
	initial,
}: {
	vehicles: Row[];
	initial: string[];
}) {
	const [q, search] = useState(""),
		[ids, select] = useState(initial);
	const visible = vehicles.filter((v) =>
		q
			.toLowerCase()
			.trim()
			.split(/\s+/)
			.every((t) => label(v.data).toLowerCase().includes(t)),
	);
	function toggle(id: string) {
		select(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
	}
	return (
		<fieldset className="wide">
			<legend>Vehicle tags · {ids.length} selected</legend>
			<p>
				Choose the exact years and variants this accessory fits. Only tagged
				vehicles qualify. Exclusions still apply.
			</p>
			<div className="choices">
				{vehicles
					.filter((v) => ids.includes(v.id))
					.map((v) => (
						<span key={v.id}>
							<input type="hidden" name="compatible" value={v.id} />
							<button
								type="button"
								aria-pressed="true"
								onClick={() => toggle(v.id)}
							>
								{label(v.data)} ×
							</button>
						</span>
					))}
			</div>
			<input
				type="search"
				placeholder="Search Thar 2026, generation or variant"
				aria-label="Filter vehicle tags"
				value={q}
				onChange={(e) => search(e.target.value)}
			/>
			<div className="checks">
				{visible.map((v) => (
					<label key={v.id}>
						<input
							type="checkbox"
							checked={ids.includes(v.id)}
							onChange={() => toggle(v.id)}
						/>
						{label(v.data)}
					</label>
				))}
			</div>
			{!visible.length && <p>No matches. Add missing variants in Vehicles.</p>}
		</fieldset>
	);
}
export function Inventory({ admin }: { admin: boolean }) {
	const [rows, set] = useState<Row[]>([]),
		[stock, balances] = useState<Record<string, Row> | null>(null),
		[query, search] = useState(""),
		[error, report] = useState(""),
		[notice, notify] = useState(""),
		[current, edit] = useState<Row | null>(),
		[jpeg, upload] = useState(""),
		[busy, lock] = useState(true);
	const load = useCallback(async () => {
		const [catalogue, counts] = await Promise.all([
			api("catalogue"),
			api("inventory").catch(() => null),
		]);
		set(catalogue.rows.filter((r: Row) => !r.archived));
		balances(counts);
	}, []);
	useEffect(() => {
		load()
			.catch(() => report("Inventory unavailable. Try Inventory again."))
			.finally(() => lock(false));
	}, [load]);
	const ofKind = (k: string) => rows.filter((r) => r.kind === k);
	const skus = ofKind("sku"),
		vehicles = ofKind("vehicle"),
		categories = ofKind("category");
	const items = skus.filter((r) =>
		[r.data.name, r.data.code, r.data.brand, r.data.tags]
			.join(" ")
			.toLowerCase()
			.includes(query.trim().toLowerCase()),
	);
	function open(row?: Row | null) {
		edit(row);
		upload("");
		report("");
		notify("");
	}
	async function save(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const form = new FormData(e.currentTarget);
		const values = Object.fromEntries(form) as Record<string, string>;
		const {
			name,
			price,
			description,
			parent,
			unit,
			installation,
			brand,
			minimum,
			quantity,
		} = values;
		const data = {
			code: `P-${crypto.randomUUID().slice(0, 12)}`,
			product: name,
			variant: "Standard",
			...current?.data,
			tags: values.tags,
			fitMode: values.fitMode || "Tagged",
			name,
			price,
			description,
			parent,
			unit,
			installation,
			brand,
			minimum,
		};
		lock(true);
		report("");
		try {
			const previous = current ? (stock?.[current.id]?.quantity ?? null) : null;
			await api("items", {
				id: current?.id,
				version: current?.version,
				data,
				jpeg: jpeg || undefined,
				stock: quantity ? { previous, quantity } : undefined,
				compatible: form.getAll("compatible"),
			});
			open();
			search("");
			notify(`${name} saved.`);
			await load().catch(() =>
				report("Saved. Reopen Inventory to refresh the list."),
			);
		} catch (e) {
			report(
				String(e) === "Error: 409"
					? "This product or stock count has changed. Reopen the product and check pending counts."
					: "Could not save. Check the required fields, stock units and prices.",
			);
		} finally {
			lock(false);
		}
	}
	const data = current?.data;
	const count = current ? stock?.[current.id] : null;
	if (admin && current !== undefined)
		return (
			<form className="editor panel" onSubmit={save}>
				<div className="row">
					<button
						type="button"
						className="quiet"
						onClick={() => open()}
						disabled={busy}
					>
						<ArrowLeft size={16} /> Cancel
					</button>
					<h2>{current ? "Edit product" : "Add product"}</h2>
				</div>
				<div className="editGrid">
					<div>
						<Photo
							image={jpeg ? `data:image/jpeg;base64,${jpeg}` : data?.image}
							name={data?.name || "Product preview"}
						/>
						<label>
							Upload image
							<input
								type="file"
								accept="image/png,image/jpeg,image/webp"
								disabled={busy}
								onChange={async (e) => {
									const file = e.target.files?.[0];
									if (!file) return;
									lock(true);
									report("");
									try {
										upload(await compress(file));
									} catch (err) {
										report(
											err instanceof Error ? err.message : "Image unavailable",
										);
									} finally {
										lock(false);
									}
								}}
							/>
						</label>
						<p>JPEG, PNG or WebP · up to 12 MB</p>
					</div>
					<div className="fields">
						<label>
							Product name
							<input
								required
								name="name"
								maxLength={160}
								defaultValue={data?.name}
							/>
						</label>
						<label>
							Category
							<select name="parent" required defaultValue={data?.parent}>
								{categories.map((c) => (
									<option key={c.id} value={c.id}>
										{c.data.name}
									</option>
								))}
							</select>
						</label>
						{!categories.length && (
							<p>Add a category in Manage catalogue first.</p>
						)}
						<label>
							Brand
							<input
								name="brand"
								required
								defaultValue={data?.brand || "Studio"}
								maxLength={120}
							/>
						</label>
						<label>
							Unit
							<select name="unit" defaultValue={data?.unit}>
								{(data ? [data.unit] : units).map((u) => (
									<option key={u}>{u}</option>
								))}
							</select>
						</label>
						<label className="wide">
							Description
							<textarea
								name="description"
								maxLength={250}
								rows={3}
								defaultValue={data?.description}
							/>
						</label>
						<label>
							Price (₹)
							<input
								type="number"
								required
								min="0"
								step="0.01"
								name="price"
								defaultValue={data?.price}
							/>
						</label>
						<label>
							Installation (₹)
							<input
								type="number"
								required
								min="0"
								step="0.01"
								name="installation"
								defaultValue={data?.installation || "0"}
							/>
						</label>
						<label>
							Stock quantity
							<input
								type="number"
								min="0"
								step="0.001"
								name="quantity"
								disabled={!stock || !!count?.pending}
								placeholder={stock ? "Not counted" : "Unavailable"}
								defaultValue={count?.quantity ?? ""}
							/>
						</label>
						<label>
							Low stock threshold
							<input
								type="number"
								required
								min="0"
								step="0.001"
								name="minimum"
								defaultValue={data?.minimum || "0"}
							/>
						</label>
						<label className="wide">
							Accessory tags (comma separated)
							<input
								name="tags"
								maxLength={250}
								placeholder="Seat covers, leather, interior"
								defaultValue={data?.tags}
							/>
						</label>
						{current &&
							ofKind("fit").some(
								(f) =>
									f.data.parent === current.id &&
									f.data.decision === "Allow" &&
									f.data.evidence !== "Studio selection",
							) && (
								<label className="wide">
									Existing catalogue rules
									<select
										name="fitMode"
										defaultValue={data?.fitMode || "Tagged"}
									>
										<option value="Tagged">Only selected vehicle tags</option>
										<option value="Rules">
											Include advanced catalogue matches
										</option>
									</select>
									Review tags before saving. Tag-only matching replaces broader
									permissions.
								</label>
							)}
						<FitTags
							vehicles={vehicles}
							initial={ofKind("fit")
								.filter(
									(f) =>
										current &&
										f.data.parent === current.id &&
										f.data.evidence === "Studio selection" &&
										f.data.decision === "Allow" &&
										!f.data.condition &&
										f.data.vehicle,
								)
								.map((f) => f.data.vehicle)}
						/>
						{count?.pending && (
							<p role="alert">
								Review the pending count in Manage catalogue before editing.
							</p>
						)}
						{error && (
							<p role="alert" className="wide">
								{error}
							</p>
						)}
						<button
							className="wide"
							type="submit"
							disabled={busy || !!count?.pending || !categories.length}
						>
							{busy ? "Working…" : "Save product"}
						</button>
					</div>
				</div>
			</form>
		);
	return (
		<>
			<div className="filterLine">
				<label className="lookup">
					<Search size={16} />
					<input
						type="search"
						aria-label="Search products"
						placeholder="Search products or tags"
						value={query}
						onChange={(e) => search(e.target.value)}
					/>
				</label>
				<span>
					{items.length} products · {vehicles.length} vehicle variants
				</span>
				{admin && (
					<button type="button" disabled={busy} onClick={() => open(null)}>
						<Plus size={17} />
						Add product
					</button>
				)}
			</div>
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{busy && <p>Loading inventory…</p>}
			<div className="products">
				{items.map((r) => {
					const b = stock?.[r.id],
						d = r.data;
					return (
						<div className="tile" key={r.id}>
							<Photo image={d.image} name={d.name} />
							<div className="details">
								<small>{d.code}</small>
								<h3>{d.name}</h3>
								<p>{d.description}</p>
								{d.tags && <small>{d.tags}</small>}
								<span>
									{!stock
										? "Stock unavailable"
										: b?.pending
											? "Count pending"
											: b?.quantity != null
												? `${Number(b.quantity)} in stock · ${d.unit}${Number(b.quantity) <= Number(d.minimum) ? " · Low stock" : ""}`
												: "Not counted"}
								</span>
								<div className="row">
									<b>
										₹
										{Number(d.price).toLocaleString("en-IN", {
											maximumFractionDigits: 2,
										})}
									</b>
									{admin && (
										<button
											type="button"
											className="quiet"
											onClick={() => open(r)}
										>
											<Pencil size={14} />
											Edit product
										</button>
									)}
								</div>
							</div>
						</div>
					);
				})}
			</div>
		</>
	);
}
