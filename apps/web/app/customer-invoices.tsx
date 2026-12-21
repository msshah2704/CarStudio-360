import { useEffect, useState } from "react";
import { api } from "./studio-api";
import {
	paid,
	totalBill,
	rupees,
	type Invoice,
	type Entry,
} from "../../../packages/validation/operations";
import { paymentText } from "./order-values";
import { pdf } from "./document-pdf";

type Bill = { id: string; document: Invoice; payments: Entry[] };
export function CustomerInvoices() {
	const [rows, set] = useState<Bill[]>(),
		[error, fail] = useState(false);
	useEffect(() => {
		let current = true,
			version = 0;
		function load() {
			const request = ++version;
			api("customer/invoices")
				.then((data) => {
					if (current && request === version) {
						set(data);
						fail(false);
					}
				})
				.catch(() => {
					if (current && request === version) fail(true);
				});
		}
		load();
		window.addEventListener("focus", load);
		return () => {
			current = false;
			window.removeEventListener("focus", load);
		};
	}, []);
	const due = rows?.reduce(
		(sum, b) => sum + totalBill(b.document.lines) - paid(b.payments, b.id),
		BigInt(0),
	);
	return (
		<details className="ops panel">
			<summary style={{ cursor: "pointer" }}>
				<strong>My invoices {rows && "(" + rows.length + ")"}</strong>{" "}
				{error
					? " · Unable to refresh"
					: rows?.length && due !== undefined
						? due > BigInt(0)
							? " · Outstanding " + rupees(due)
							: " · Paid"
						: null}
			</summary>
			{error ? (
				<p role="alert">Invoices unavailable. Reload to retry.</p>
			) : !rows ? (
				<p>Loading invoices…</p>
			) : !rows.length ? (
				<p>No invoices yet.</p>
			) : (
				rows.map(({ id, document: e, payments }) => {
					const total = totalBill(e.lines);
					return (
						<div key={id} className="record workRow">
							<div>
								<h3>
									{e.number} · {e.day}
								</h3>
								<p>{e.vehicle}</p>
								<p>
									{e.lines.map((l) => l.name + " × " + l.quantity).join(", ")}
								</p>
								<p>{paymentText(total, paid(payments, id))}</p>
							</div>
							<div className="workPrice">
								<strong>{rupees(total)}</strong>
								<button
									type="button"
									onClick={() => pdf({ ...e, id, notes: "" }, payments)}
								>
									Download PDF
								</button>
							</div>
						</div>
					);
				})
			)}
		</details>
	);
}
