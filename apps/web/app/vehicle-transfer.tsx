import {
	inventoryCsv,
	inventoryTemplate,
	previewInventory,
} from "./inventory-csv";
import type { Row } from "../../../packages/validation/catalogue";
import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { studioName } from "./studio-name";
import { api } from "./studio-api";
import { previewCsv, vehicleCsv } from "./vehicle-csv";

function download(name: string, content: string) {
	const a = document.createElement("a");
	a.href = URL.createObjectURL(
		new Blob([content], { type: "text/csv;charset=utf-8" }),
	);
	a.download =
		name.replace(/^CarStudio/, () =>
			studioName().replace(/[^\p{L}\p{N}-]+/gu, "-"),
		) + ".csv";
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function VehicleTransfer({
	inventory = false,
	rows = [],
	busy,
	lock,
	reload,
}: {
	inventory?: boolean;
	rows?: Row[];
	busy: boolean;
	lock: (b: boolean) => void;
	reload: () => Promise<void>;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [preview, set] = useState<
			ReturnType<typeof previewCsv> | ReturnType<typeof previewInventory>
		>(),
		[error, report] = useState(""),
		[notice, notify] = useState("");
	async function run(job: () => Promise<void>) {
		lock(true);
		report("");
		notify("");
		try {
			await job();
		} catch (e) {
			const msg = e instanceof Error ? e.message : "";
			report(
				msg === "409"
					? "Catalogue changed or duplicate found. Export the latest CSV and try again."
					: msg && !/^\d+$/.test(msg)
						? msg
						: "Could not complete the request. Check the latest export before retrying.",
			);
		} finally {
			lock(false);
		}
	}
	async function read(file: File) {
		set(undefined);
		if (file.size > 5000000) throw Error("Use a CSV smaller than 5 MB.");
		const text = new TextDecoder("utf-8", { fatal: true }).decode(
			await file.arrayBuffer(),
		);
		const fresh = (await api("catalogue")).rows;
		set(
			inventory
				? previewInventory(text, fresh, await api("inventory"))
				: previewCsv(text, fresh),
		);
	}
	async function save() {
		if (!preview || preview.errors.length || !preview.changes.length) return;
		const result = await api(
			"items",
			inventory
				? { inventory: preview.changes }
				: { vehicles: preview.changes },
		);
		set(undefined);
		notify(
			`Saved ${result.saved} records. Download a fresh export before making more edits.`,
		);
		await reload().catch(() =>
			report("Reopen this page to refresh the directory."),
		);
	}
	const added = preview?.changes.filter((r) => !r.id).length || 0;
	return (
		<div className="vehicleTransfer">
			<div className="choices">
				<button
					type="button"
					disabled={busy}
					onClick={() => input.current?.click()}
				>
					<Upload size={16} />
					Import CSV
				</button>
				<input
					hidden
					ref={input}
					type="file"
					accept=".csv,text/csv"
					aria-label={inventory ? "Inventory CSV file" : "Vehicle CSV file"}
					onChange={(e) => {
						const file = e.target.files?.[0];
						e.target.value = "";
						if (file) run(() => read(file));
					}}
				/>
				<button
					type="button"
					disabled={busy}
					onClick={() =>
						run(async () =>
							download(
								`CarStudio-${inventory ? "inventory" : "vehicles"}-${new Date().toISOString().slice(0, 10)}`,
								inventory
									? inventoryCsv(
											(await api("catalogue")).rows,
											await api("inventory"),
										)
									: vehicleCsv((await api("catalogue")).rows),
							),
						)
					}
				>
					<Download size={16} />
					Export latest CSV
				</button>
				<button
					type="button"
					onClick={() =>
						inventory
							? download(
									"CarStudio-inventory-template",
									inventoryTemplate(rows),
								)
							: download("CarStudio-template", vehicleCsv([]))
					}
				>
					Download template
				</button>
			</div>
			<details>
				<summary>How to fill in the CSV</summary>
				{inventory ? (
					<>
						<p>
							Replace the sample row. Use an existing category and type product
							or service. Leave code, version and previous stock blank for new
							entries. Keep all three unchanged for edits. Export includes every
							active product and service.
						</p>
						<p>
							Enter a price in rupees. Stock is the new total. Blank keeps the
							current quantity. Leave stock, unit and brand empty for services.
						</p>
						<p>
							Separate exact vehicle entries or codes from Vehicles with |.
							Example: CS-CAR-0-0 | CS-CAR-0-1. A blank compatibility cell
							clears selected tags. Advanced catalogue rules are separate. Save
							as UTF-8 CSV with up to 100 changes.
						</p>
					</>
				) : (
					<>
						<p>
							Use one row per company, model or variant. For a company, fill
							only company. For a model, fill company and model. For a variant,
							also enter generation, year, variant and colour. A variant
							automatically appears under its company and model.
						</p>
						<p>
							Leave code and version blank for new entries. Keep both for edits.
							Blank optional cells clear those details. Image cells hold
							references, not photos. Export includes the entire active
							directory regardless of filters. Removing rows does not delete
							records.
						</p>
						<p>Save as UTF-8 CSV. Import up to 200 changes per batch.</p>
					</>
				)}
			</details>
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{preview && (
				<div className="csvReview">
					<h3>Review import</h3>
					<p>
						{added} new · {preview.changes.length - added} updates ·{" "}
						{preview.skipped} unchanged · {preview.errors.length} errors
					</p>
					<div style={{ maxHeight: 240, overflow: "auto" }}>
						{preview.errors.length > 0 && (
							<div role="alert">
								{preview.errors.map((msg) => (
									<div key={msg}>{msg}</div>
								))}
							</div>
						)}
						{preview.changes.slice(0, 200).map((r) => (
							<div key={r.data.code}>
								{r.id ? "Update" : "Add"} ·{" "}
								{r.kind === "vehicle" ? "variant" : r.kind} ·{" "}
								{r.kind === "model" ? `${r.data.make} ` : ""}
								{r.data.name}
								{inventory && (
									<>
										{" "}
										· ₹{r.data.price}{" "}
										{"stock" in r && r.stock
											? ` · Stock → ${r.stock.quantity}`
											: ""}
										{"compatible" in r && r.compatible
											? ` · ${r.compatible.length} vehicle tags`
											: ""}
									</>
								)}
							</div>
						))}
					</div>
					<div className="choices">
						<button
							type="button"
							aria-pressed="true"
							disabled={
								busy || !!preview.errors.length || !preview.changes.length
							}
							onClick={() => run(save)}
						>
							Confirm import
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => {
								set(undefined);
								report("");
							}}
						>
							Cancel
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
