import { VehicleTransfer } from "./vehicle-transfer";
import { useCallback, useState, useEffect, type FormEvent } from "react";
import { fields, type Row } from "../../../packages/validation/catalogue";
import { api } from "./studio-api";
import { Photo } from "./studio-photo";
import { compress } from "./compress";

export function label(d: Row["data"]) {
	return vehicleDetails(d, true);
}
const unique = (list: string[]) =>
	Array.from(new Set(list.filter(Boolean))).sort();
function vehicleDetails(d: Row["data"], full = false) {
	return [
		full && `${d.make} ${d.model}`,
		d.year,
		d.generation,
		full && d.variant,
		d.colour,
		d.interior,
		d.engine,
		d.fuel,
		d.transmission,
		d.drive,
		d.seats && `${d.seats} seats`,
		d.doors && `${d.doors} doors`,
		d.body,
		d.spec,
	]
		.filter(Boolean)
		.join(" · ");
}
export function Vehicles() {
	const [rows, set] = useState<Row[]>([]),
		[make, choose] = useState(""),
		[model, pick] = useState(""),
		[mode, show] = useState(""),
		[current, edit] = useState<Row>(),
		[error, report] = useState(""),
		[busy, lock] = useState(true),
		[jpeg, upload] = useState(""),
		[message, notify] = useState("");
	const load = useCallback(async () => {
		const res = await api("catalogue");
		set(
			res.rows.filter(
				(r: Row) =>
					!r.archived && ["company", "model", "vehicle"].includes(r.kind),
			),
		);
	}, []);
	useEffect(() => {
		load()
			.catch(() => report("Cannot load vehicles. Reopen Vehicles."))
			.finally(() => lock(false));
	}, [load]);
	const companies = unique(
		rows.map((r) => (r.kind === "company" ? r.data.name : r.data.make)),
	);
	const models = unique(
		rows
			.filter((r) => r.data.make === make)
			.map((r) => (r.kind === "model" ? r.data.name : r.data.model)),
	);
	const cars = rows.filter(
		(r) =>
			r.kind === "vehicle" &&
			(!make || r.data.make === make) &&
			(!model || r.data.model === model),
	);
	function open(next: string, row?: Row) {
		show(next);
		edit(row);
		report("");
		notify("");
		upload("");
	}
	async function save(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const data = Object.fromEntries(
			new FormData(e.currentTarget),
		) as Row["data"];
		data.code = current?.data.code || `V-${crypto.randomUUID()}`;
		if (mode !== "company") data.make = make;
		if (mode === "vehicle") {
			data.model = model;
			data.name = [
				make,
				model,
				data.year,
				data.generation,
				data.variant,
				data.colour,
			].join(" ");
			if (current?.data.image) data.image = current.data.image;
		} else {
			data.name = data.name.trim();
			if (
				(mode === "company" ? companies : models).some(
					(v) => v.toLowerCase() === data.name.toLowerCase(),
				)
			) {
				report("Already listed. Select it from the directory.");
				return;
			}
		}
		lock(true);
		report("");
		try {
			await api("items", {
				kind: mode,
				id: current?.id,
				version: current?.version,
				data,
				jpeg: jpeg || undefined,
			});
			if (mode === "company") {
				choose(data.name);
				pick("");
			}
			if (mode === "model") pick(data.name);
			open("");
			notify(`${data.name} saved.`);
			await load().catch(() => report("Reopen Vehicles to refresh."));
		} catch (err) {
			report(
				String(err) === "Error: 409"
					? "Check for a duplicate or updated record. For a change to a linked vehicle’s fit details, add a separate variant."
					: "Check the vehicle details and try again.",
			);
		} finally {
			lock(false);
		}
	}
	return (
		<div className={mode ? "editor panel" : "vehicleDirectory"}>
			{!mode && (
				<VehicleTransfer
					busy={busy}
					lock={lock}
					reload={async () => {
						choose("");
						pick("");
						notify("");
						report("");
						await load();
					}}
				/>
			)}
			<div className="fields">
				<label>
					Company
					<select
						disabled={busy || !!mode}
						value={make}
						onChange={(e) => {
							choose(e.target.value);
							pick("");
							notify("");
						}}
					>
						<option value="">All companies</option>
						{companies.map((x) => (
							<option key={x}>{x}</option>
						))}
					</select>
				</label>
				<label>
					Car model
					<select
						disabled={!make || busy || !!mode}
						value={model}
						onChange={(e) => {
							pick(e.target.value);
							notify("");
						}}
					>
						<option value="">All models</option>
						{models.map((x) => (
							<option key={x}>{x}</option>
						))}
					</select>
				</label>
			</div>
			{!mode ? (
				<>
					<div className="choices">
						{["company", "model", "vehicle"].map((k, i) => (
							<button
								key={k}
								type="button"
								disabled={busy || (i > 0 && !make) || (i === 2 && !model)}
								onClick={() => open(k)}
							>
								{["Add company", "Add model", "Add variant"][i]}
							</button>
						))}
					</div>
					<p>
						Select a company and model to add a variant. Each year and
						generation has its own accessory tags.
					</p>
					{message && <p role="status">{message}</p>}
					<div className="products">
						{cars.map((r) => (
							<div key={r.id} className="tile">
								<Photo image={r.data.image} name={r.data.name} />
								<div className="details">
									<h3>
										{r.data.make} {r.data.model} {r.data.variant}
									</h3>
									<p>{vehicleDetails(r.data)}</p>
									<button
										className="quiet"
										type="button"
										onClick={() => {
											choose(r.data.make);
											pick(r.data.model);
											open("vehicle", r);
										}}
									>
										Edit variant
									</button>
								</div>
							</div>
						))}
					</div>
				</>
			) : (
				<form onSubmit={save}>
					<h2>
						{mode === "vehicle"
							? `${current ? "Edit" : "Add"} variant · ${make} ${model}`
							: mode === "model"
								? `Add model · ${make}`
								: "Add company"}
					</h2>
					{mode !== "vehicle" ? (
						<label>
							{mode === "model" ? "Model name" : "Company name"}
							<input name="name" maxLength={60} required />
						</label>
					) : (
						<div className="editGrid">
							<div>
								<Photo
									image={
										jpeg
											? `data:image/jpeg;base64,${jpeg}`
											: current?.data.image
									}
									name="Car preview"
								/>
								<label>
									Upload car image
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
											} catch {
												report("Choose a JPEG, PNG or WebP under 12 MB.");
											} finally {
												lock(false);
											}
										}}
									/>
								</label>
								<p>
									Use a separate variant for a new model year or a different
									body shape. Accessories stay with their original vehicle.
								</p>
							</div>
							<div className="fields">
								{Object.entries(fields.vehicle)
									.filter(
										([k]) =>
											!["make", "model", "name", "code", "image"].includes(k),
									)
									.map(([k, f]) => (
										<label key={k}>
											{f.label}
											{f.optional ? " (optional)" : ""}
											<input
												defaultValue={current?.data[k]}
												name={k}
												required={!f.optional}
												maxLength={k === "notes" ? 250 : 40}
												pattern={f.pattern?.source}
												placeholder={
													k === "year"
														? "2026"
														: k === "generation"
															? "e.g. Gen 2"
															: ""
												}
											/>
										</label>
									))}
							</div>
						</div>
					)}
					<div className="row">
						<button
							type="button"
							className="quiet"
							disabled={busy}
							onClick={() => open("")}
						>
							Cancel
						</button>
						<button type="submit" disabled={busy}>
							Save {mode === "vehicle" ? "variant" : mode}
						</button>
					</div>
				</form>
			)}
			{error && <p role="alert">{error}</p>}
		</div>
	);
}
