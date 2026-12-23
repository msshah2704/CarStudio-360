import {Loading} from "./loading";
import { VehicleTransfer } from "./vehicle-transfer";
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
		[selected, selectProducts] = useState<string[]>([]),
		[destination, setDestination] = useState(""),
		[renaming, rename] = useState(false),
		[category, chooseCategory] = useState(""),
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
	const skus = rows.filter((r) => r.kind === "sku" || r.kind === "service"),
		vehicles = ofKind("vehicle"),
		categories = ofKind("category");
	const names = new Map(categories.map((c) => [c.id, c.data.name]));
	const group = categories.find((c) => c.id === category);
	const linked = rows.filter((r) => group && r.data.parent === group.id);
	function clearSelection() {
		selectProducts([]);
		setDestination("");
	}
	function filterCategory(id: string) {
		clearSelection();
		rename(false);
		chooseCategory(id);
		search("");
		notify("");
		report("");
	}
	async function change(
		path: string,
		body: object,
		next: string,
		message: string,
	) {
		lock(true);
		report("");
		notify("");
		try {
			const result = await api(path, body);
			filterCategory(
				next || (path === "catalogue" && "kind" in body ? result.id : ""),
			);
			notify(message);
			await load().catch(() =>
				report("Saved. Refresh Inventory to see the updated list."),
			);
			return true;
		} catch (e) {
			report(
				String(e) === "Error: 409"
					? "Check for duplicate names, linked records or pending stock counts. Refresh Inventory before retrying."
					: "Could not confirm the change. Refresh Inventory and check the records.",
			);
			return false;
		} finally {
			lock(false);
		}
	}
	async function saveCategory(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const name = String(new FormData(form).get("category"))
			.trim()
			.replace(/\s+/g, " ");
		const target = renaming ? group : undefined;
		notify("");
		report("");
		if (
			!name ||
			categories.some(
				(c) =>
					c.id !== target?.id &&
					c.data.name.toLowerCase() === name.toLowerCase(),
			)
		)
			return report("Enter a new, unique category name.");
		if (
			await change(
				"catalogue",
				{
					action: "save",
					kind: "category",
					id: target?.id,
					version: target?.version,
					data: {
						...(target?.data ?? {
							code: `CAT-${crypto.randomUUID().slice(0, 12)}`,
						}),
						name,
					},
				},
				target?.id || "",
				target
					? `Category renamed to ${name}.`
					: `${name} created. Add a product or move existing products here.`,
			)
		)
			form.reset();
	}
	function removeCategory() {
		if (
			!group ||
			linked.length ||
			!confirm(`Delete empty category “${group.data.name}”?`)
		)
			return;
		change(
			"catalogue",
			{ action: "archive", id: group.id, version: group.version },
			"",
			"Category deleted.",
		);
	}
	const moving = skus.filter(
		(r) => selected.includes(r.id) && r.data.parent !== destination,
	);
	function moveProducts() {
		if (
			!destination ||
			!moving.length ||
			moving.length > 100 ||
			!confirm(`Move ${moving.length} products to ${names.get(destination)}?`)
		)
			return;
		change(
			"items",
			{
				destination,
				products: moving.map(({ id, version }) => ({ id, version })),
			},
			destination,
			`Moved ${moving.length} to ${names.get(destination)}.`,
		);
	}
	const items = skus.filter(
		(r) =>
			(!category || r.data.parent === category) &&
			[
				names.get(r.data.parent),
				r.data.name,
				r.data.code,
				r.data.brand,
				r.data.tags,
			]
				.join(" ")
				.toLowerCase()
				.includes(query.trim().toLowerCase()),
	);
	const groups = new Map<string, Row[]>();
	for (const row of items) {
		const key = row.data.parent;
		const entries = groups.get(key) ?? [];
		entries.push(row);
		groups.set(key, entries);
	}
	function open(row?: Row | null) {
		clearSelection();
		rename(false);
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
		const data =
			current?.kind === "service"
				? { ...current.data, name, parent, price, scope: description }
				: {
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
				kind: current?.kind ?? "sku",
				id: current?.id,
				version: current?.version,
				data,
				jpeg: jpeg || undefined,
				stock: quantity ? { previous, quantity } : undefined,
				compatible: form.getAll("compatible"),
			});
			open();
			search("");
			if (category) chooseCategory(parent);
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
	const service = current?.kind === "service";
	const count = current ? stock?.[current.id] : null;
	if (admin && current !== undefined)
		return (
			<form className="panel" onSubmit={save}>
				<div className="row">
					<button
						type="button"
						className="quiet"
						onClick={() => open()}
						disabled={busy}
					>
						<ArrowLeft size={16} /> Cancel
					</button>
					<h2>
						{service
							? "Edit service"
							: current
								? "Edit product"
								: "Add product"}
					</h2>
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
							<select
								name="parent"
								required
								defaultValue={data?.parent || category || undefined}
							>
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
						{!service && (
							<>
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
							</>
						)}
						<label className="wide">
							Description
							<textarea
								name="description"
								maxLength={250}
								rows={3}
								required={service}
								defaultValue={service ? data?.scope : data?.description}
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
						{!service && (
							<>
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
												<option value="Tagged">
													Only selected vehicle tags
												</option>
												<option value="Rules">
													Include advanced catalogue matches
												</option>
											</select>
											Review tags before saving. Tag-only matching replaces
											broader permissions.
										</label>
									)}
							</>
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
			{admin && (
				<VehicleTransfer
					inventory
					rows={rows}
					busy={busy}
					lock={lock}
					reload={async () => {
						filterCategory("");
						await load();
					}}
				/>
			)}
			<div className="inventoryTools">
				<label>
					Category
					<select
						aria-label="Inventory category"
						disabled={busy}
						value={category}
						onChange={(e) => filterCategory(e.target.value)}
					>
						<option value="">All categories ({skus.length})</option>
						{categories.map((c) => (
							<option key={c.id} value={c.id}>
								{c.data.name} (
								{skus.filter((s) => s.data.parent === c.id).length})
							</option>
						))}
					</select>
				</label>
				<label>
					Find products
					<span className="lookup">
						<Search size={16} />
						<input
							type="search"
							aria-label="Search products"
							placeholder="Search products or tags"
							value={query}
							disabled={busy}
							onChange={(e) => {
								clearSelection();
								search(e.target.value);
							}}
						/>
					</span>
				</label>
				{admin && (
					<button
						type="button"
						disabled={busy || !categories.length}
						onClick={() => open(null)}
					>
						<Plus size={17} />
						Add product
					</button>
				)}
			</div>
			{admin && (
				<div className="categoryActions">
					<form
						key={renaming ? category : "create"}
						className="newCategory"
						onSubmit={saveCategory}
					>
						<input
							name="category"
							aria-label={renaming ? "Category name" : "New category name"}
							placeholder="New category name"
							defaultValue={renaming ? group?.data.name : ""}
							maxLength={renaming ? 250 : 60}
							disabled={busy}
							required
						/>
						<button type="submit" className="quiet" disabled={busy}>
							{renaming ? "Save category" : "Create category"}
						</button>
					</form>
					{group && (
						<div className="row">
							<button
								type="button"
								className="quiet"
								disabled={busy}
								onClick={() => rename(!renaming)}
							>
								{renaming ? "Cancel" : "Edit category"}
							</button>
							{!renaming && (
								<button
									type="button"
									className="quiet"
									disabled={busy || !!linked.length}
									onClick={removeCategory}
								>
									Delete category
								</button>
							)}
						</div>
					)}
					{group && !!linked.length && !renaming && (
						<p>
							Move linked products, services or subcategories before deleting
							this category.
						</p>
					)}
				</div>
			)}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{busy && <Loading>Loading inventory…</Loading>}
			<h3>
				{names.get(category) || "All products"} · {items.length}
			</h3>
			{!busy && !items.length && (
				<p>
					{query
						? "No matching products."
						: "No products in this category yet."}
				</p>
			)}
			{admin && items.length > 0 && (
				<div className="moveTools">
					<label>
						<input
							type="checkbox"
							disabled={busy}
							checked={selected.length === items.length}
							onChange={(e) =>
								selectProducts(e.target.checked ? items.map((r) => r.id) : [])
							}
						/>{" "}
						Select all ({items.length})
					</label>
					{selected.length > 0 && (
						<>
							<span>{selected.length} selected</span>
							<select
								aria-label="Move to category"
								disabled={busy}
								value={destination}
								onChange={(e) => setDestination(e.target.value)}
							>
								<option value="">Move to category…</option>
								{categories
									.filter((c) => c.id !== category)
									.map((c) => (
										<option key={c.id} value={c.id}>
											{c.data.name}
										</option>
									))}
							</select>
							<button
								type="button"
								disabled={
									busy || !destination || !moving.length || moving.length > 100
								}
								onClick={moveProducts}
							>
								Move products ({moving.length})
							</button>
							{moving.length > 100 && <p>Move up to 100 products at a time.</p>}
							{destination && moving.length < selected.length && (
								<span>Products already in this category will stay there.</span>
							)}
						</>
					)}
				</div>
			)}
			{Array.from(groups)
				.sort(([a], [b]) =>
					(names.get(a) || "").localeCompare(names.get(b) || ""),
				)
				.map(([parent, products]) => (
					<div className="products stockList" key={parent}>
						{!category && (
							<h3 className="groupName">
								{names.get(parent) || "Uncategorised"} · {products.length}
							</h3>
						)}
						{products.map((r) => {
							const b = stock?.[r.id],
								d = r.data;
							return (
								<div className="tile" key={r.id}>
									<div className="thumbnail">
										{admin && (
											<input
												type="checkbox"
												aria-label={`Select ${d.name}`}
												checked={selected.includes(r.id)}
												disabled={busy}
												onChange={(e) =>
													selectProducts(
														e.target.checked
															? [...selected, r.id]
															: selected.filter((id) => id !== r.id),
													)
												}
											/>
										)}
										<Photo image={d.image} name={d.name} />
									</div>
									<div className="details">
										<small>
											{names.get(d.parent) || "Uncategorised"} · {d.code}
										</small>
										<h3>{d.name}</h3>
										<p>{d.description || d.scope}</p>
										{d.tags && <small>{d.tags}</small>}
										<span>
											{r.kind === "service"
												? "Service · No stock required"
												: !stock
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
													disabled={busy}
													onClick={() => open(r)}
												>
													<Pencil size={14} />
													{r.kind === "service"
														? "Edit service"
														: "Edit product"}
												</button>
											)}
										</div>
									</div>
								</div>
							);
						})}
					</div>
				))}
		</>
	);
}
