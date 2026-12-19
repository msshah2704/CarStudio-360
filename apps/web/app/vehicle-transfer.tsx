import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { api } from "./studio-api";
import { previewCsv, vehicleCsv } from "./vehicle-csv";

function download(name: string, content: string) {
	const a = document.createElement("a");
	a.href = URL.createObjectURL(
		new Blob([content], { type: "text/csv;charset=utf-8" }),
	);
	a.download = `${name}.csv`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function VehicleTransfer({
	busy,
	lock,
	reload,
}: {
	busy: boolean;
	lock: (b: boolean) => void;
	reload: () => Promise<void>;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [preview, set] = useState<ReturnType<typeof previewCsv>>(),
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
		set(previewCsv(text, (await api("catalogue")).rows));
	}
	async function save() {
		if (!preview || preview.errors.length || !preview.changes.length) return;
		const result = await api("items", { vehicles: preview.changes });
		set(undefined);
		notify(
			`Saved ${result.saved} records. Download a fresh export before making more edits.`,
		);
		await reload().catch(() =>
			report("Reopen Vehicles to refresh the directory."),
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
					aria-label="Vehicle CSV file"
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
								`CarStudio-vehicles-${new Date().toISOString().slice(0, 10)}`,
								vehicleCsv((await api("catalogue")).rows),
							),
						)
					}
				>
					<Download size={16} />
					Export latest CSV
				</button>
				<button
					type="button"
					onClick={() => download("CarStudio-template", vehicleCsv([]))}
				>
					Download template
				</button>
			</div>
			<details>
				<summary>How to fill in the CSV</summary>
				<p>
					Use one row per company, model or variant. For a company, fill only
					company. For a model, fill company and model. For a variant, also
					enter generation, year, variant and colour. A variant automatically
					appears under its company and model.
				</p>
				<p>
					Leave code and version blank for new entries. Keep both for edits.
					Blank optional cells clear those details. Image cells hold references,
					not photos. Export includes the entire active directory regardless of
					filters. Removing rows does not delete records.
				</p>
				<p>Save as UTF-8 CSV. Import up to 200 changes per batch.</p>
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
