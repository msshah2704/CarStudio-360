import { Loading } from "./loading";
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
	const [filter, select] = useState("All");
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
		<section className="ops panel">
			<h2>
				<strong>My invoices {rows && "(" + rows.length + ")"}</strong>{" "}
				{error
					? " · Unable to refresh"
					: rows?.length && due !== undefined
						? due > BigInt(0)
							? " · Outstanding " + rupees(due)
							: " · Paid"
						: null}
			</h2>
			<label>
				Payment status
				<select value={filter} onChange={(e) => select(e.target.value)}>
					{["All", "Paid", "Unpaid", "Partially paid", "Outstanding"].map(
						(v) => (
							<option key={v}>{v}</option>
						),
					)}
				</select>
			</label>
			{error ? (
				<p role="alert">Invoices unavailable. Reload to retry.</p>
			) : !rows ? (
				<Loading>Loading invoices…</Loading>
			) : !rows.length ? (
				<p>No invoices yet.</p>
			) : (
				rows.map(({ id, document: e, payments }) => {
					const total = totalBill(e.lines),
						received = paid(payments, id);
					const status =
						received >= total
							? "Paid"
							: received > BigInt(0)
								? "Partially paid"
								: "Unpaid";
					if (
						filter !== "All" &&
						filter !== status &&
						!(filter === "Outstanding" && received < total)
					)
						return null;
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
									onClick={() => pdf({ ...e, id, notes: "" }, payments, true)}
								>
									View PDF
								</button>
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
		</section>
	);
}
