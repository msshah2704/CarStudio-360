import { BillingChart } from "./billing-chart";
import { estimates, paymentText, unbilled } from "./order-values";
import { studioName, brandImage } from "./studio-name";
import { api } from "./studio-api";
import { useState } from "react";
import {
	decimalValue,
	cents,
	paid,
	rupees,
	totalBill,
	type Entry,
	type Person,
	type Workspace,
} from "../../../packages/validation/operations";
import { documentText, pdf, type DocumentEntry } from "./document-pdf";
import { today, type Summary } from "./reports";
import { values, type Save } from "./operations";
type Data = { w: Workspace; save: Save };
const blank = () => ({
	name: "",
	category: "",
	price: "0",
	quantity: 1,
	tax: "0",
	warranty: "",
});
function Day({ min }: { min?: string }) {
	return (
		<label>
			Date
			<input required type="date" min={min} name="day" defaultValue={today()} />
		</label>
	);
}
function Vehicle({ person }: { person?: Person }) {
	return (
		<label>
			Vehicle / registration
			<input required name="vehicle" list="registrations" />
			<datalist id="registrations">
				{person?.profile.vehicles.map((v) => (
					<option key={v.registration} value={v.registration}>
						{v.make} {v.model}
					</option>
				))}
			</datalist>
		</label>
	);
}
function WorkerPicker({
	w,
	lead,
	assistant,
	workers,
	onChange,
}: {
	w: Workspace;
	lead: string;
	assistant: string;
	workers: string[];
	onChange: (ids: string[]) => void;
}) {
	const candidates = w.people.filter(
		(p) =>
			p.kind === "staff" && p.active && p.id !== lead && p.id !== assistant,
	);
	return (
		<fieldset className="workerPicker">
			<legend>Workers ({workers.length})</legend>
			<p>
				Select everyone doing the work. This does not change the revenue split.
			</p>
			<div>
				{candidates.map((p) => (
					<label key={p.id}>
						<input
							type="checkbox"
							checked={workers.includes(p.id)}
							onChange={(event) =>
								onChange(
									event.target.checked
										? [...workers, p.id]
										: workers.filter((id) => id !== p.id),
								)
							}
						/>
						<span>
							{p.name} · {p.profile.code}
						</span>
					</label>
				))}
				{!candidates.length && <p>No other active employees.</p>}
			</div>
		</fieldset>
	);
}
function Create({
	initial,
	w,
	a,
	save,
	billing,
	done,
}: { initial?: Entry; a: Person; billing: boolean; done: () => void } & Data) {
	const [lines, change] = useState(
			initial?.draftLines ?? [
				{ ...blank(), name: initial?.kind === "job" ? initial.service : "" },
			],
		),
		[ref, link] = useState(initial?.id ?? ""),
		[gst, tax] = useState(false),
		[lead, choose] = useState(""),
		[assistant, assist] = useState(""),
		[workers, setWorkers] = useState<string[]>([]);
	const jobs = w.entries.filter(
		(e) =>
			e.kind === "job" &&
			e.person === a.id &&
			!w.entries.some((i) => i.kind === "invoice" && i.reference === e.id),
	);
	const job = jobs.find((e) => e.id === ref);
	const employees = w.people.filter((p) => p.kind === "staff" && p.active);
	const total = lines.every(
		(l) =>
			Number.isInteger(l.quantity) &&
			[l.price, l.tax].every((s) => /^\d+(\.\d{1,2})?$/.test(s)),
	)
		? totalBill(lines)
		: BigInt(0);
	return (
		<form
			className="record"
			onSubmit={async (e) => {
				const v = values(e);
				if (
					!confirm(
						billing
							? "Record this invoice permanently with these prices?"
							: "Assign this work?",
					)
				)
					return;
				const data = billing
					? {
							kind: "invoice",
							person: a.id,
							number: v.number,
							day: v.day,
							vehicle: job?.kind === "job" ? job.vehicle : v.vehicle,
							reference: ref,
							lines,
							taxType: gst ? "GST" : "Non-GST",
							notes: v.notes,
						}
					: {
							kind: "job",
							day: v.day,
							person: a.id,
							vehicle: v.vehicle,
							lead,
							workers,
							assistant,
							share: assistant ? Number(v.share) : 0,
							service: v.service,
							notes: v.notes,
						};
				if (await save(data)) done();
			}}
		>
			<h3>
				{billing ? "Record invoice" : "Assign job"} · {a.name}
			</h3>
			<div className="filters">
				<Day min={job?.day} />
				{billing && (
					<>
						<label>
							Invoice number
							<input name="number" required />
						</label>
						<label>
							Related job
							<select
								disabled={!!initial}
								value={ref}
								onChange={(e) => {
									const id = e.target.value;
									const selected = jobs.find((j) => j.id === id);
									if (
										lines.some((l) => l.name || l.price !== "0") &&
										!confirm("Replace current items with the selected job?")
									)
										return;
									link(id);
									change(
										selected?.draftLines ?? [
											{
												...blank(),
												name: selected?.kind === "job" ? selected.service : "",
											},
										],
									);
								}}
							>
								<option value="">No job attribution</option>
								{jobs.map(
									(j) =>
										j.kind === "job" && (
											<option key={j.id} value={j.id}>
												{j.day} · {j.service} · {j.vehicle}
											</option>
										),
								)}
							</select>
						</label>
					</>
				)}
				{job?.kind === "job" ? <p>{job.vehicle}</p> : <Vehicle person={a} />}
				{billing ? (
					<label>
						Invoice type
						<select
							value={gst ? "GST" : "Non-GST"}
							onChange={(e) => {
								tax(e.target.value === "GST");
								change(lines.map((l) => ({ ...l, tax: "0" })));
							}}
						>
							<option>Non-GST</option>
							<option>GST</option>
						</select>
					</label>
				) : (
					<>
						<label>
							Service / work
							<input name="service" required />
						</label>
						<label>
							Lead employee
							<select
								required
								value={lead}
								onChange={(e) => {
									choose(e.target.value);
									setWorkers(workers.filter((id) => id !== e.target.value));
									assist("");
								}}
							>
								<option value="">Choose employee</option>
								{employees.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name} · {p.profile.code}
									</option>
								))}
							</select>
						</label>
						<label>
							Assisting employee
							<select
								value={assistant}
								onChange={(e) => {
									assist(e.target.value);
									setWorkers(workers.filter((id) => id !== e.target.value));
								}}
							>
								<option value="">Individual work</option>
								{employees
									.filter((p) => p.id !== lead)
									.map((p) => (
										<option key={p.id} value={p.id}>
											{p.name} · {p.profile.code}
										</option>
									))}
							</select>
						</label>
						{assistant && (
							<label>
								Assistant share %
								<input
									type="number"
									min="1"
									max="99"
									name="share"
									required
									defaultValue="30"
								/>
							</label>
						)}
					</>
				)}
			</div>
			{!billing && (
				<WorkerPicker
					w={w}
					lead={lead}
					assistant={assistant}
					workers={workers}
					onChange={setWorkers}
				/>
			)}
			{billing && (
				<>
					<p>
						Enter prices before tax. For GST records enter the tax amount for
						the entire line from the original bill.
					</p>
					{lines.map((l, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: Unsaved rows are fully controlled by the parent form.
						<div key={`line-${i}`} className="filters">
							{(Object.keys(l) as (keyof typeof l)[]).map((k) => {
								const numeric = ["quantity", "price", "tax"].includes(k);
								if (k === "tax" && !gst) return null;
								return (
									<label key={k}>
										{
											{
												name: "Product or service",
												quantity: "Quantity",
												category: "Category",
												price: "Unit price ₹",
												tax: "Line tax ₹",
												warranty: "Warranty",
											}[k]
										}
										<input
											required={numeric || k === "name"}
											type={numeric ? "number" : "text"}
											step={k === "quantity" ? 1 : "0.01"}
											min={k === "quantity" ? 1 : 0}
											value={l[k]}
											onChange={(e) =>
												change(
													lines.map((line, n) =>
														n === i
															? {
																	...line,
																	[k]:
																		k === "quantity"
																			? Number(e.target.value)
																			: e.target.value,
																}
															: line,
													),
												)
											}
										/>
									</label>
								);
							})}
							{lines.length > 1 && (
								<button
									className="quiet"
									type="button"
									onClick={() => change(lines.filter((_, n) => n !== i))}
								>
									Remove line
								</button>
							)}
						</div>
					))}
					<div className="row">
						<button
							type="button"
							className="quiet"
							onClick={() => change([...lines, blank()])}
						>
							Add line
						</button>
						<h2>Total {rupees(total)}</h2>
					</div>
				</>
			)}
			<label>
				Notes
				<textarea name="notes" />
			</label>
			<button type="submit">{billing ? "Save invoice" : "Save job"}</button>
		</form>
	);
}
function Receipt({ e, w, save }: { e: DocumentEntry } & Data) {
	const [show, open] = useState(false);
	const [error, report] = useState("");
	async function download() {
		report("");
		try {
			const result = await api("operations/document", { id: e.id });
			pdf(result.document, result.entries);
		} catch {
			report("Download unavailable. Check your admin session and try again.");
		}
	}
	const balance =
		e.kind === "invoice"
			? totalBill(e.lines) - paid(w.entries, e.id)
			: BigInt(0);
	const settled = w.entries.some(
		(p) => p.kind === "paid" && p.reference === e.id,
	);
	return (
		<div className="record">
			<div className="row invoiceSummary">
				<button
					type="button"
					className="quiet"
					aria-expanded={show}
					onClick={() => open(!show)}
				>
					<span>
						{e.snapshot?.name} {show ? "−" : "+"}
					</span>
					<span className="invoiceNumber">
						{e.kind === "invoice" ? e.number : e.month} · {e.day}
					</span>
				</button>
				<b>{rupees(cents(e.total || "0"))}</b>
				<span
					className={
						(e.kind === "invoice" ? !balance : settled)
							? "status finished"
							: "status"
					}
				>
					{e.kind === "invoice"
						? balance
							? `${balance === totalBill(e.lines) ? "Unpaid" : "Partially paid"} · ${rupees(balance)} due`
							: "Paid"
						: settled
							? "Paid"
							: "Pending"}
				</span>
				<button type="button" onClick={download}>
					Download PDF
				</button>
			</div>
			{error && <p role="alert">{error}</p>}
			{show && (
				<>
					<pre className="document">{documentText(e, w.entries)}</pre>
					<div className="choices">
						<button
							type="button"
							onClick={() => {
								const tab = window.open("", "_blank");
								if (!tab) return;
								tab.document.title = studioName();
								tab.document.body.style.whiteSpace = "pre-wrap";
								tab.document.body.textContent = documentText(e, w.entries);
								const logo = brandImage();
								if (logo) {
									const icon = logo.cloneNode() as HTMLImageElement;
									icon.style.cssText =
										"display:block;max-height:72px;max-width:200px";
									tab.document.body.prepend(icon);
								}
								tab.print();
							}}
						>
							Print
						</button>
						{e.kind === "invoice" && (
							<a
								href={`mailto:${encodeURIComponent(e.snapshot?.email || "")}?subject=${encodeURIComponent(e.number)}`}
							>
								Email draft · attach downloaded PDF
							</a>
						)}
					</div>
					{e.kind === "invoice" && balance > 0 && (
						<form
							className="filters"
							onSubmit={async (ev) => {
								const d = values(ev);
								if (
									confirm("Record this payment?") &&
									(await save({ kind: "payment", reference: e.id, ...d }))
								)
									open(false);
							}}
						>
							<Day min={e.day} />
							<label>
								Payment amount ₹
								<input
									name="amount"
									required
									type="number"
									step=".01"
									min=".01"
									max={decimalValue(balance)}
									defaultValue={decimalValue(balance)}
								/>
							</label>
							<label>
								Method
								<select name="method">
									{["UPI", "Cash", "Card", "Bank transfer", "Other"].map(
										(m) => (
											<option key={m}>{m}</option>
										),
									)}
								</select>
							</label>
							<label>
								Receipt reference
								<input name="receipt" />
							</label>
							<button type="submit">Record payment</button>
						</form>
					)}
					{e.kind === "payslip" && !settled && (
						<button
							type="button"
							onClick={() => {
								if (confirm("Confirm salary was paid?"))
									save({ kind: "paid", reference: e.id, day: today() });
							}}
						>
							Mark paid
						</button>
					)}
				</>
			)}
		</div>
	);
}
function Work({ w, save, e }: { e: Extract<Entry, { kind: "job" }> } & Data) {
	const [team, setTeam] = useState<{ ids: string[]; revision: number } | null>(
		null,
	);
	const done = w.entries.find(
		(r) => r.kind === "complete" && r.reference === e.id,
	);
	const bill = w.entries.find(
		(i) => i.kind === "invoice" && i.reference === e.id,
	);
	const name = (id: string) => w.people.find((a) => a.id === id)?.name;
	const proposed =
		e.estimate && cents(e.estimate) > BigInt(0) ? e.draftLines : undefined;
	const [editing, edit] = useState(false);
	const client = w.people.find(
		(a) => a.id === e.person && a.kind === "customer",
	);
	return (
		<div className="record workRow">
			<div className="workInfo">
				<div className="jobMeta">
					<span className={done ? "status finished" : "status"}>
						{done ? "Completed" : "In progress"}
					</span>{" "}
					{e.day}
					{done && done.day !== e.day && " · Completed " + done.day}
				</div>
				<h3>
					{name(e.person)} · {e.vehicle}
				</h3>
				<p>{e.service}</p>
				{e.notes && <p>{e.notes}</p>}
				<p>
					Lead {name(e.lead)} ({100 - e.share}%)
					{e.assistant &&
						" · Assisted by " + name(e.assistant) + " (" + e.share + "%)"}
				</p>
				<p>
					<strong>{done ? "Worked by" : "Workers"}</strong> ·{" "}
					{e.workers?.length
						? e.workers.map((id) => name(id) ?? "Former employee").join(", ")
						: "None assigned"}
				</p>
				{!done && !team && (
					<button
						type="button"
						onClick={() =>
							setTeam({ ids: e.workers ?? [], revision: e.teamRevision ?? 0 })
						}
					>
						{e.workers?.length ? "Manage workers" : "Assign workers"}
					</button>
				)}
				{!done && team && (
					<div>
						<WorkerPicker
							w={w}
							lead={e.lead}
							assistant={e.assistant}
							workers={team.ids}
							onChange={(ids) => setTeam({ ...team, ids })}
						/>
						<div className="row">
							<button
								type="button"
								onClick={async () => {
									if (
										await save({
											kind: "workers",
											job: e.id,
											revision: team.revision,
											workers: team.ids,
										})
									)
										setTeam(null);
								}}
							>
								Save workers
							</button>
							<button type="button" onClick={() => setTeam(null)}>
								Cancel
							</button>
						</div>
					</div>
				)}
			</div>
			<div className="workPrice">
				{bill?.kind === "invoice" ? (
					<>
						<span>Invoice {bill.number}</span>
						<strong>{rupees(totalBill(bill.lines))}</strong>
						<p>
							{paymentText(totalBill(bill.lines), paid(w.entries, bill.id))}
						</p>
					</>
				) : (
					<>
						<span>Awaiting invoice · Estimate</span>
						<strong>
							{e.estimate === undefined
								? "Price unavailable"
								: rupees(cents(e.estimate))}
						</strong>
						{client?.active && (
							<button
								type="button"
								className="quiet"
								onClick={() => edit(!editing)}
							>
								{editing ? "Cancel invoice" : "Create invoice"}
							</button>
						)}
					</>
				)}
			</div>
			{editing && client && !bill && (
				<Create
					initial={e}
					w={w}
					a={client}
					save={save}
					billing
					done={() => edit(false)}
				/>
			)}
			{!done && (
				<details className="finishJob">
					<summary>Complete job</summary>
					<form
						className="filters"
						onSubmit={(ev) => {
							const d = values(ev);
							const billingLines = bill
								? undefined
								: (proposed ?? [
										{ ...blank(), name: e.service, price: d.price },
									]);
							if (
								confirm(
									billingLines
										? "Complete this job and issue an unpaid Non-GST invoice for " +
												rupees(totalBill(billingLines)) +
												"?"
										: "Complete this job using the existing invoice?",
								)
							)
								save({
									kind: "complete",
									reference: e.id,
									day: d.day,
									billingLines,
								});
						}}
					>
						<Day min={e.day} />
						{!bill && !proposed && (
							<label>
								Bill amount ₹
								<input
									type="number"
									name="price"
									min="0.01"
									step="0.01"
									required
								/>
							</label>
						)}
						{!bill && <span>Issues an unpaid Non-GST invoice</span>}
						<button type="submit">Complete job</button>
					</form>
				</details>
			)}
		</div>
	);
}
export function Transactions({
	w,
	save,
	mode,
	customer,
}: { mode: string; customer?: Person } & Data) {
	const [person, select] = useState(customer?.id || ""),
		[reverse, sort] = useState(false),
		[open, show] = useState(false),
		[query, search] = useState(
			mode === "jobs"
				? (new URLSearchParams(location.search).get("job") ?? "")
				: "",
		);
	const a = w.people.find((p) => p.id === person);
	const billing = mode === "billing";
	const entries = w.entries
		.filter(
			(e) =>
				e.kind === (billing ? "invoice" : "job") &&
				"person" in e &&
				(!person || e.person === person) &&
				[JSON.stringify(e), w.people.find((p) => p.id === e.person)?.name]
					.join(" ")
					.toLowerCase()
					.includes(query.toLowerCase()),
		)
		.sort((a, b) => (reverse ? -1 : 1) * a.day.localeCompare(b.day));
	const queue = unbilled(w)
		.filter(
			(j) =>
				(!person || j.person === person) &&
				[
					j.vehicle,
					j.service,
					j.day,
					w.people.find((p) => p.id === j.person)?.name,
				]
					.join(" ")
					.toLowerCase()
					.includes(query.toLowerCase()),
		)
		.sort((a, b) => (reverse ? -1 : 1) * a.day.localeCompare(b.day));
	const total = entries.reduce(
		(s, e) => (e.kind === "invoice" ? s + totalBill(e.lines) : s),
		BigInt(0),
	);
	return (
		<>
			<div className="filters ledgerTools">
				{!customer && (
					<label>
						Customer
						<select
							value={person}
							onChange={(e) => {
								select(e.target.value);
								show(false);
							}}
						>
							<option value="">All customers</option>
							{w.people
								.filter((p) => p.kind === "customer")
								.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name} · {p.profile.code}
									</option>
								))}
						</select>
					</label>
				)}
				<label>
					Search history
					<input
						type="search"
						value={query}
						placeholder={
							billing
								? "Invoice, customer or item"
								: "Customer, vehicle or service"
						}
						onChange={(e) => search(e.target.value)}
					/>
				</label>
				<button className="quiet" type="button" onClick={() => sort(!reverse)}>
					{reverse ? "Newest first" : "Oldest first"}
				</button>
				<button type="button" disabled={!a?.active} onClick={() => show(!open)}>
					{open ? "Cancel" : billing ? "New invoice" : "New job"}
				</button>
			</div>
			{!a && !queue.length && (
				<p>
					Select a customer to {billing ? "record an invoice" : "assign a job"}.
				</p>
			)}
			{a && open && (
				<Create
					w={w}
					save={save}
					a={a}
					billing={billing}
					done={() => show(false)}
				/>
			)}
			{billing && !open && queue.length > 0 && (
				<>
					<details className="invoiceQueue" open={!entries.length}>
						<summary>
							Awaiting invoice · {queue.length}{" "}
							{queue.length === 1 ? "job" : "jobs"}
						</summary>
						{queue.map((j) => (
							<Work key={j.id} e={j} w={w} save={save} />
						))}
					</details>
				</>
			)}
			{billing && (
				<h3>
					Issued invoices · {entries.length} · {rupees(total)}
				</h3>
			)}
			{!entries.length && !open && (
				<p className="emptyState">
					{billing
						? query
							? "No matching invoices."
							: "No invoices issued yet."
						: "No matching jobs."}
				</p>
			)}
			{entries.map((e) =>
				e.kind === "invoice" ? (
					<Receipt key={e.id} e={e} w={w} save={save} />
				) : e.kind === "job" ? (
					<Work key={e.id} e={e} w={w} save={save} />
				) : null,
			)}
		</>
	);
}
export function History({
	w,
	save,
	r,
	a,
	tab,
}: { a: Person; r: Summary; tab: string } & Data) {
	const [year, set] = useState(today().slice(0, 4));
	const [period, choosePeriod] = useState(today().slice(0, 7));
	const issued = w.entries.some(
		(e) => e.kind === "payslip" && e.person === a.id && e.month === period,
	);
	if (tab === "Invoices")
		return <Transactions mode="billing" customer={a} w={w} save={save} />;
	if (tab === "Work history")
		return (
			<>
				{w.entries.map(
					(e) =>
						e.kind === "job" &&
						(e.lead === a.id ||
							e.assistant === a.id ||
							e.workers?.includes(a.id)) && (
							<Work key={e.id} e={e} w={w} save={save} />
						),
				)}
				{!r.assigned && <p>No assignments yet.</p>}
			</>
		);
	if (tab === "Performance") {
		const months = Array.from(
			{ length: 12 },
			(_, i) => `${year}-${String(i + 1).padStart(2, "0")}`,
		);
		const totals = months.map((m) =>
			r.breakdown
				.filter((x) => x.day.startsWith(m))
				.reduce((n, x) => n + x.amount, BigInt(0)),
		);
		return (
			<>
				<label className="yearField">
					Year
					<input
						type="number"
						min="1900"
						max="2099"
						value={year}
						onChange={(e) => set(e.target.value)}
					/>
				</label>
				<h3>
					Unbilled estimate ·{" "}
					{rupees(estimates(w, a.id, year + "-01-01", year + "-12-31").amount)}
				</h3>
				<h3>
					Attributed billing ·{" "}
					{rupees(totals.reduce((a, b) => a + b, BigInt(0)))}
				</h3>
				<BillingChart months={months} amounts={totals} />
				{r.breakdown
					.filter((b) => b.day.startsWith(year))
					.map((b) => (
						<p key={b.id}>
							{b.day} · {b.number} · {b.role} · {rupees(b.amount)}
						</p>
					))}
			</>
		);
	}
	if (tab === "Payroll")
		return (
			<>
				<h3>Current monthly pay</h3>
				<p>
					Basic {rupees(cents(a.profile.salary))} + allowances{" "}
					{rupees(cents(a.profile.allowances))} + incentives{" "}
					{rupees(cents(a.profile.commission))} − deductions{" "}
					{rupees(cents(a.profile.deductions))}
				</p>
				<b>Net pay for a new slip · {rupees(r.salary)}</b>
				{r.salary <= 0 && (
					<p>Set a positive net salary in Edit profile to create a payslip.</p>
				)}
				{issued && (
					<p role="status">
						Already issued for {period}. Select another month to create a new
						slip.
					</p>
				)}
				<form
					className="filters"
					onSubmit={(e) => {
						const d = values(e);
						if (
							!issued &&
							r.salary > 0 &&
							confirm(
								`Issue ${rupees(r.salary)} for ${period} using the current salary? This slip will keep these amounts.`,
							)
						)
							save({ kind: "payslip", person: a.id, ...d });
					}}
				>
					<Day />
					<label>
						Pay period
						<input
							type="month"
							name="month"
							value={period}
							onChange={(e) => choosePeriod(e.target.value)}
							required
						/>
					</label>
					<button type="submit" disabled={issued || !period || r.salary <= 0}>
						Create payslip
					</button>
				</form>
				<h3>Issued payslips</h3>
				<p>
					Each slip keeps the salary and allowances recorded on its issue date.
				</p>
				{w.entries.map(
					(e) =>
						e.kind === "payslip" &&
						e.person === a.id && <Receipt key={e.id} e={e} w={w} save={save} />,
				)}
				<h3>Salary history</h3>
				{w.entries.map(
					(e) =>
						e.kind === "salary" &&
						e.person === a.id && (
							<p key={e.id}>
								{e.day} · Basic {rupees(cents(e.salary))} · Allowances{" "}
								{rupees(cents(e.allowances))} · Incentives{" "}
								{rupees(cents(e.commission))} · Deductions{" "}
								{rupees(cents(e.deductions))}
							</p>
						),
				)}
			</>
		);
	if (tab === "Service history")
		return (
			<>
				<Transactions mode="jobs" customer={a} w={w} save={save} />
				<h3>Purchases & warranties</h3>
				{w.entries.map(
					(e) =>
						e.kind === "invoice" &&
						e.person === a.id && (
							<p key={e.id}>
								{e.day} · {e.vehicle} ·{" "}
								{e.lines.map((l) => [l.name, l.warranty].join(" ")).join(", ")}
							</p>
						),
				)}
			</>
		);
	return (
		<>
			<form
				className="filters"
				onSubmit={async (e) => {
					const form = e.currentTarget;
					const d = values(e);
					if (await save({ kind: "activity", person: a.id, ...d }))
						form.reset();
				}}
			>
				<Day />
				<label>
					Activity
					<select name="category">
						{[
							"Visit",
							"Booking",
							"Cancellation",
							"Message",
							"Service reminder",
						].map((v) => (
							<option key={v}>{v}</option>
						))}
					</select>
				</label>
				<label>
					Vehicle
					<input name="vehicle" />
				</label>
				<label>
					Notes
					<input required maxLength={160} name="notes" />
				</label>
				<label>
					Reminder
					<input type="date" name="reminder" />
				</label>
				<button type="submit">Save activity</button>
			</form>
			{w.entries.map(
				(e) =>
					e.kind === "activity" &&
					e.person === a.id && (
						<p key={e.id}>
							{e.day} · {e.category} · {e.vehicle} · {e.notes}{" "}
							{e.reminder && ` · Due ${e.reminder}`}
						</p>
					),
			)}
		</>
	);
}
