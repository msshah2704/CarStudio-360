import { useState } from "react";
import { categories, commission } from "../../../packages/validation/showroom";
import {
	cents,
	rupees,
	decimalValue,
} from "../../../packages/validation/operations";
import { today } from "./reports";
import { useData, useSave, stamp, type Save } from "./showroom";
type Partner = {
	id: string;
	data: {
		type: string;
		active: boolean;
		name: string;
		mobile: string;
		company: string;
		branch: string;
		brand: string;
		email: string;
		address: string;
		notes: string;
		whatsapp: string;
		contact: string;
	};
};
type Revision = {
	status: string;
	amount: string;
	base: string;
	rate: string;
	paid: string;
	payment?: string;
	action: string;
	reference: string;
	method: string;
	date: string;
	notes: string;
	created: string;
	actor: string;
};
type Row = {
	job: string;
	id: string;
	person: string;
	customer: string;
	vehicle: string;
	service: string;
	invoice: string;
	number: string;
	total: string;
	received: string;
	created: string;
	partner: string;
	history: Revision[];
};
type Data = { records: Row[]; partners: Partner[]; unlinked: Row[] };
const label = (p: Partner) =>
	[p.data.name, p.data.company, p.data.branch, p.data.mobile]
		.filter(Boolean)
		.join(" · ");
function PartnerForm({ p, done }: { p?: Partner; done: (id: string) => void }) {
	const [error, report] = useState(""),
		[busy, lock] = useState(false);
	return (
		<form
			className="opsCard"
			onSubmit={async (e) => {
				e.preventDefault();
				if (busy) return;
				lock(true);
				const f = new FormData(e.currentTarget);
				try {
					const result = await api("showroom", {
						action: "partner",
						id: p?.id,
						data: { ...Object.fromEntries(f), active: f.has("active") },
					});
					done(result.id);
				} catch {
					report(
						"Could not save. Check mobile, company and branch details and permissions.",
					);
				} finally {
					lock(false);
				}
			}}
		>
			<div className="opsGrid">
				<label>
					Referral type
					<select name="type" defaultValue={p?.data.type}>
						{categories.map((v) => (
							<option key={v}>{v}</option>
						))}
					</select>
				</label>
				{(
					[
						"name",
						"mobile",
						"whatsapp",
						"email",
						"company",
						"brand",
						"branch",
						"contact",
						"address",
						"notes",
					] as const
				).map((k) => (
					<label key={k}>
						{k === "contact"
							? "Contact person"
							: k[0].toUpperCase() + k.slice(1)}
						<input
							name={k}
							defaultValue={p?.data[k]}
							type={k === "email" ? "email" : "text"}
							required={k === "name" || k === "mobile"}
						/>
					</label>
				))}
			</div>
			<p>Dealerships and showroom partners require a company and branch.</p>
			<label>
				<input
					type="checkbox"
					name="active"
					defaultChecked={p?.data.active ?? true}
				/>
				Active
			</label>
			{error && <p role="alert">{error}</p>}
			<button disabled={busy} type="submit">
				Save partner
			</button>
		</form>
	);
}
import { api } from "./studio-api";
export function PartnerPicker({
	value,
	onChange,
}: {
	value: string;
	onChange: (id: string) => void;
}) {
	const { data, state, refresh } = useData<Partner[]>("partners");
	const [query, search] = useState(""),
		[add, toggle] = useState(false);
	return (
		<div className="showOps">
			{state}
			<label>
				Search partners
				<input
					type="search"
					value={query}
					onChange={(e) => search(e.target.value)}
					placeholder="Name, mobile or branch"
				/>
			</label>
			<label>
				Referral partner
				<select value={value} onChange={(e) => onChange(e.target.value)}>
					<option value="">Select a partner</option>
					{data
						?.filter(
							(p) =>
								p.data.active &&
								(p.id === value ||
									label(p).toLowerCase().includes(query.toLowerCase())),
						)
						.map((p) => (
							<option key={p.id} value={p.id}>
								{label(p)}
							</option>
						))}
				</select>
			</label>
			<button type="button" onClick={() => toggle(!add)}>
				{add ? "Cancel" : "Add referral partner"}
			</button>
			{add && (
				<PartnerForm
					done={(id) => {
						refresh();
						toggle(false);
						onChange(id);
					}}
				/>
			)}
		</div>
	);
}
const status = (r: Row) => r.history.at(-1)?.status ?? "Pending";
const amount = (s?: string) => cents(s || "0");
function Finance({ r, save }: { r: Row; save: Save }) {
	const last = r.history.at(-1),
		paid = amount(last?.paid),
		balance = amount(last?.amount) - paid;
	const [base, setBase] = useState(last?.base ?? ""),
		[rate, setRate] = useState(last?.rate ?? ""),
		[action, pick] = useState("propose");
	const settled = amount(r.received) >= amount(r.total) && !!r.total;
	const proposed = [base, rate].every((x) => /^\d{1,14}(\.\d{1,2})?$/.test(x))
		? commission(base, rate)
		: "0";
	return (
		<section className="opsCard">
			<h3>
				{r.customer} · {r.vehicle}
			</h3>
			<p>{r.service}</p>
			<p>
				Order {r.id} · Invoice {r.number ?? "pending"}
			</p>
			<strong>
				{status(r)} · Commission {rupees(amount(last?.amount))} · Paid{" "}
				{rupees(paid)}
			</strong>
			{!settled && (
				<p>Approval is on hold until the invoice is paid in full.</p>
			)}
			<form
				className="opsLine"
				onSubmit={(e) => {
					e.preventDefault();
					const fields = Object.fromEntries(new FormData(e.currentTarget));
					save({
						...fields,
						action,
						job: r.id,
						revision: r.history.length,
						request: crypto.randomUUID(),
					});
				}}
			>
				<label>
					Decision
					<select value={action} onChange={(e) => pick(e.target.value)}>
						{Object.entries({
							propose: "Calculate & save",
							approve: "Approve",
							pay: "Record payment",
							hold: "Hold",
							decline: "Not applicable",
							cancel: "Cancel commission",
							refund: "Flag refund",
							cancelOrder: "Flag cancelled order",
						}).map(([v, l]) => (
							<option
								key={v}
								value={v}
								disabled={
									(v === "approve" && !settled) ||
									(v === "pay" &&
										(!settled ||
											!["Approved", "Partially paid"].includes(status(r))))
								}
							>
								{l}
							</option>
						))}
					</select>
				</label>
				{action === "propose" && (
					<>
						<label>
							Eligible amount ₹
							<input
								name="amount"
								required
								type="number"
								min=".01"
								max={r.total}
								step=".01"
								value={base}
								onChange={(e) => setBase(e.target.value)}
							/>
						</label>
						<label>
							Commission %
							<input
								name="rate"
								required
								type="number"
								min=".01"
								max="100"
								step=".01"
								value={rate}
								onChange={(e) => setRate(e.target.value)}
							/>
						</label>
						<strong>{rupees(amount(proposed))}</strong>
					</>
				)}
				{(action === "pay" || action === "refund") && (
					<label>
						Amount ₹
						<input
							type="number"
							name="amount"
							min=".01"
							max={action === "pay" ? decimalValue(balance) : r.total}
							step=".01"
							required
						/>
					</label>
				)}
				{action === "pay" && (
					<>
						<label>
							Payment date
							<input
								type="date"
								name="date"
								required
								max={today()}
								defaultValue={today()}
							/>
						</label>
						<label>
							Method
							<input required name="method" />
						</label>
						<label>
							Transaction reference
							<input required name="reference" />
						</label>
					</>
				)}
				<label>
					Internal notes
					<input
						name="notes"
						required={!["pay", "propose", "approve"].includes(action)}
					/>
				</label>
				<button type="submit">Save decision</button>
			</form>
			{["refund", "cancelOrder"].includes(action) && (
				<p>
					Flags this commission for review only. Customer billing stays
					unchanged.
				</p>
			)}
			{r.history.map((h) => (
				<p key={h.created}>
					{stamp(h.created)} · {h.action} · {h.status} · {h.rate}% of ₹{h.base}{" "}
					· ₹{h.payment ?? h.amount} {h.date} {h.method} {h.reference} {h.notes}
				</p>
			))}
		</section>
	);
}
export function Referrals({ financial }: { financial: boolean }) {
	const { data, state, refresh } = useData<Data>("referrals");
	const { save, feedback } = useSave(refresh);
	const [tab, select] = useState("Dashboard"),
		[partner, choose] = useState(""),
		[query, search] = useState(""),
		[from, start] = useState(""),
		[to, end] = useState(""),
		[filter, setFilter] = useState(""),
		[page, setPage] = useState(0),
		[sort, order] = useState("Newest"),
		[focus, view] = useState(""),
		[link, setLink] = useState("");
	if (!data) return state;
	const profile = data.partners.find((p) => p.id === partner);
	const matches = (s: string) => s.toLowerCase().includes(query.toLowerCase());
	const rows = data.records
		.filter(
			(r) =>
				(!partner || r.partner === partner) &&
				(!from || r.created.slice(0, 10) >= from) &&
				(!to || r.created.slice(0, 10) <= to) &&
				(!filter || status(r) === filter) &&
				matches(
					JSON.stringify([
						data.partners.find((p) => p.id === r.partner)?.data,
						r.customer,
						r.service,
						r.vehicle,
						r.id,
						r.number,
					]),
				),
		)
		.sort((a, b) =>
			sort === "Newest"
				? b.created.localeCompare(a.created)
				: sort === "Customer"
					? a.customer.localeCompare(b.customer)
					: Number(amount(b.total) - amount(a.total)),
		);
	const sum = (fn: (r: Row) => bigint) =>
		rupees(rows.reduce((s, r) => s + fn(r), BigInt(0)));
	const partners = data.partners.filter((p) => matches(JSON.stringify(p.data)));
	const approved = (r: Row) =>
		["Paid", "Approved", "Partially paid"].includes(status(r));
	const focused = rows.find((r) => r.id === focus);
	const top = data.partners
		.map((p) => ({
			p,
			total: rows.reduce(
				(s, r) => s + (r.partner === p.id ? amount(r.total) : BigInt(0)),
				BigInt(0),
			),
		}))
		.filter((x) => x.total > BigInt(0))
		.sort((a, b) => Number(b.total - a.total))
		.slice(0, 5);
	function reset() {
		search("");
		start("");
		end("");
		setFilter("");
		view("");
		setPage(0);
	}
	function open(p: Partner) {
		reset();
		choose(p.id);
		select("Partner profile");
	}
	return (
		<div className="showOps partnerBoard">
			{state}
			<div className="opsLine partnerTabs">
				{[
					"Dashboard",
					"Partners",
					"Referral history",
					...(financial ? ["Commissions"] : []),
				].map((t) => (
					<button
						type="button"
						aria-pressed={tab === t}
						key={t}
						onClick={() => {
							reset();
							choose("");
							select(t);
						}}
					>
						{t}
					</button>
				))}
			</div>
			{profile && (
				<section className="opsCard">
					<h3>{label(profile)}</h3>
					<p>
						{profile.data.type} · {profile.data.brand} · {profile.data.email} ·{" "}
						{profile.data.address}
					</p>
					<details>
						<summary>Edit partner</summary>
						<PartnerForm p={profile} done={refresh} />
					</details>
				</section>
			)}
			<details className="refinePartners">
				<summary>
					Search and filters {(query || from || to || filter) && "· Active"}
				</summary>
				<div className="opsLine partnerFilters">
					<label>
						Search
						<input
							placeholder="Partner, company or customer"
							type="search"
							value={query}
							onChange={(e) => {
								search(e.target.value);
								setPage(0);
							}}
						/>
					</label>
					{tab !== "Partners" && (
						<>
							<label>
								From
								<input
									type="date"
									value={from}
									onChange={(e) => {
										start(e.target.value);
										setPage(0);
									}}
								/>
							</label>
							<label>
								To
								<input
									type="date"
									value={to}
									onChange={(e) => {
										end(e.target.value);
										setPage(0);
									}}
								/>
							</label>
							{["Month", "Year"].map((x) => (
								<button
									key={x}
									type="button"
									onClick={() => {
										start(
											today().slice(0, x === "Month" ? 7 : 4) +
												(x === "Month" ? "-01" : "-01-01"),
										);
										end(today());
										setPage(0);
									}}
								>
									This {x.toLowerCase()}
								</button>
							))}
							<select
								aria-label="Commission status"
								value={filter}
								onChange={(e) => {
									setFilter(e.target.value);
									setPage(0);
								}}
							>
								<option value="">All statuses</option>
								{[...new Set(data.records.map(status))].map((s) => (
									<option key={s}>{s}</option>
								))}
							</select>
							<select
								aria-label="Sort"
								value={sort}
								onChange={(e) => order(e.target.value)}
							>
								{["Newest", "Customer", "Billing amount"].map((s) => (
									<option key={s}>{s}</option>
								))}
							</select>
						</>
					)}
					<button type="button" onClick={reset}>
						Reset
					</button>
				</div>
			</details>
			{feedback}
			{tab === "Partners" ? (
				<>
					<details>
						<summary>Add referral partner</summary>
						<PartnerForm done={refresh} />
					</details>
					<div className="opsGrid">
						{partners.map((p) => (
							<button key={p.id} type="button" onClick={() => open(p)}>
								{label(p)} · {p.data.active ? p.data.type : "Inactive"}
							</button>
						))}
					</div>
					{!partners.length && <p>No partners found.</p>}
				</>
			) : (
				<>
					{tab === "Referral history" && (
						<details>
							<summary>Link an existing order</summary>
							<PartnerPicker value={link} onChange={setLink} />
							<form
								className="opsLine"
								onSubmit={(e) => {
									e.preventDefault();
									save({
										action: "attach",
										partner: link,
										job: new FormData(e.currentTarget).get("job"),
									});
								}}
							>
								<select required aria-label="Order" name="job">
									<option value="">Choose order</option>
									{data.unlinked.map((j) => (
										<option key={j.id} value={j.id}>
											{j.customer} · {j.service} · {j.id}
										</option>
									))}
								</select>
								<button type="submit" disabled={!link}>
									Link referral
								</button>
							</form>
						</details>
					)}
					<div className="opsGrid partnerMetrics">
						{Object.entries({
							Partners: partner ? 1 : data.partners.length,
							Customers: new Set(rows.map((r) => r.person)).size,
							Orders: rows.length,
							"Billed revenue": sum((r) => amount(r.total)),
							Approved: sum((r) =>
								approved(r) ? amount(r.history.at(-1)?.amount) : BigInt(0),
							),
							Paid: sum((r) => amount(r.history.at(-1)?.paid)),
							Outstanding: sum((r) =>
								approved(r)
									? amount(r.history.at(-1)?.amount) -
										amount(r.history.at(-1)?.paid)
									: BigInt(0),
							),
						}).map(([k, v]) => (
							<div key={k} className="opsCard">
								<small>{k}</small>
								<h3>{v}</h3>
							</div>
						))}
					</div>
					{tab === "Dashboard" && top.length > 0 && (
						<section className="opsCard">
							<h3>Top partners by billing</h3>
							{top.map((x) => (
								<p key={x.p.id}>
									{x.p.data.name} · {rupees(x.total)}
								</p>
							))}
						</section>
					)}
					{focused && financial && (
						<Finance
							r={focused}
							key={focused.id + focused.history.length}
							save={save}
						/>
					)}
					{!rows.length ? (
						<p>No matching referrals.</p>
					) : (
						<div className="opsTable">
							<table>
								<thead>
									<tr>
										{[
											"Referral / date",
											"Partner",
											"Customer / vehicle",
											"Service / invoice",
											"Billing",
											"Rate",
											"Commission",
											"Status",
											"Actions",
										].map((h) => (
											<th key={h}>{h}</th>
										))}
									</tr>
								</thead>
								<tbody>
									{rows.slice(page * 10, page * 10 + 10).map((r) => {
										const p = data.partners.find((p) => p.id === r.partner),
											last = r.history.at(-1);
										return (
											<tr key={r.id}>
												<td data-title="Reference">
													{r.id.slice(0, 8)}
													<br />
													{r.created.slice(0, 10)}
												</td>
												<td data-title="Partner">
													{p && (
														<button type="button" onClick={() => open(p)}>
															{p.data.name} · {p.data.type} {p.data.company}
														</button>
													)}
												</td>
												<td data-title="Customer">
													{r.customer}
													<br />
													{r.vehicle}
												</td>
												<td data-title="Service">
													{r.service}
													<br />
													{r.number ?? "Awaiting invoice"}
												</td>
												<td data-title="Billing">{rupees(amount(r.total))}</td>
												<td data-title="Rate">
													{last ? last.rate + "%" : "—"}
												</td>
												<td data-title="Commission">
													{rupees(amount(last?.amount))}
												</td>
												<td data-title="Status">{status(r)}</td>
												<td data-title="">
													<button type="button" onClick={() => view(r.id)}>
														Manage
													</button>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					)}
					<div className="opsLine">
						<button
							type="button"
							disabled={!page}
							onClick={() => setPage(page - 1)}
						>
							Previous
						</button>
						Page {page + 1}
						<button
							type="button"
							disabled={(page + 1) * 10 >= rows.length}
							onClick={() => setPage(page + 1)}
						>
							Next
						</button>
					</div>
				</>
			)}
		</div>
	);
}
