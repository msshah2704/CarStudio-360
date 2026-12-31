import { Loading } from "./loading";
import { BillingChart } from "./billing-chart";
import { useState, useEffect, type FormEvent } from "react";
import { estimates, priceWorkspace } from "./order-values";
import { api } from "./studio-api";
import {
	rupees,
	netPay,
	decimalValue,
	paid,
	totalBill,
	type Workspace,
	type Person,
	type Profile,
	eligibleOrderStaff,
} from "../../../packages/validation/operations";
import {
	customerColumns,
	employeeColumns,
	download,
	summary,
	today,
	unpackPage,
	type DirectoryPage,
	type Col,
} from "./reports";
import { compress } from "./compress";
import { Photo } from "./studio-photo";
import { History, Transactions } from "./transactions";
export type Save = (data: object, path?: string) => Promise<boolean>;
export function values(e: FormEvent<HTMLFormElement>) {
	e.preventDefault();
	return Object.fromEntries(new FormData(e.currentTarget)) as Record<
		string,
		string
	>;
}
export function Cards({ data }: { data: Record<string, string | number> }) {
	return (
		<div className="metrics">
			{Object.entries(data).map(([k, v]) => (
				<div key={k}>
					<span>{k}</span>
					<b>{v}</b>
				</div>
			))}
		</div>
	);
}
const display = (v: string | bigint | number) =>
	typeof v === "bigint" ? rupees(v) : v === "" ? "—" : v;
const src = (a: Person) =>
	a.profile.image ? `data:image/jpeg;base64,${a.profile.image}` : "";
export function Operations({
	mode,
	create,
	invite,
}: {
	mode: string;
	create: () => void;
	invite: () => void;
}) {
	const [w, set] = useState<Workspace>(),
		[busy, lock] = useState(true),
		[error, report] = useState(""),
		[notice, notify] = useState(""),
		[id, select] = useState("");
	const [revision, bump] = useState(0);
	const directoryMode = mode === "employees" || mode === "customers";
	useEffect(() => {
		if (directoryMode && !id) {
			set({ people: [], entries: [] });
			lock(false);
			return;
		}
		let stopped = false;
		lock(true);
		api("operations")
			.then(priceWorkspace)
			.then((data) => {
				if (!Array.isArray(data.people)) throw Error();
				if (!stopped) set(data);
			})
			.catch(() => report("Records unavailable. Reopen this section to retry."))
			.finally(() => {
				if (!stopped) lock(false);
			});
		return () => {
			stopped = true;
		};
	}, [directoryMode, id]);
	const save: Save = async (data, path = "operations") => {
		lock(true);
		report("");
		notify("");
		try {
			await api(path, data);
			notify("Saved.");
			const next =
				directoryMode && !id
					? { people: [], entries: [] }
					: await api("operations");
			set(await priceWorkspace(next));
			bump((value) => value + 1);
			return true;
		} catch (e) {
			report(
				String(e) === "Error: 409"
					? "Duplicate record or outdated profile. Check the ID, invoice number, payroll month and linked job."
					: String(e) === "Error: 400"
						? "Check dates, amounts, contact fields and job assignments. Payments cannot exceed the balance."
						: "Could not refresh records. Reopen this section before retrying.",
			);
			return false;
		} finally {
			lock(false);
		}
	};
	const a = w?.people.find((a) => a.id === id);
	function open(next: string) {
		if (next) set(undefined);
		select(next);
		notify("");
		report("");
	}
	return (
		<div className="ops panel" data-workspace={mode}>
			{busy && <Loading>Loading records…</Loading>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{w && (
				<fieldset disabled={busy}>
					{mode === "overview" ? (
						<Overview w={w} />
					) : a ? (
						<Detail key={a.id} w={w} a={a} save={save} back={() => open("")} />
					) : mode === "jobs" || mode === "billing" ? (
						<Transactions w={w} mode={mode} save={save} />
					) : (
						<Directory
							key={revision}
							staff={mode === "employees"}
							open={open}
							add={mode === "employees" ? create : invite}
							save={save}
						/>
					)}
				</fieldset>
			)}
		</div>
	);
}
function Directory({
	staff,
	open,
	add,
	save,
}: {
	staff: boolean;
	open: (id: string) => void;
	add: () => void;
	save: Save;
}) {
	const [expanded, expand] = useState(false);
	const [filters, filter] = useState<Record<string, string>>({}),
		[sort, by] = useState<Col>(staff ? "name" : "bills"),
		[desc, reverse] = useState(!staff),
		[page, jump] = useState(0);
	const f = (k: string) => filters[k] || "";
	const [result, show] = useState<DirectoryPage>(),
		[failure, fail] = useState(false),
		[pending, wait] = useState(false);
	useEffect(() => {
		let ignore = false;
		wait(true);
		fail(false);
		const timer = setTimeout(() => {
			api("operations/directory", {
				staff,
				filters,
				sort,
				desc,
				page,
				exportAll: false,
			})
				.then((data) => {
					if (!ignore) show(unpackPage(data.page));
				})
				.catch(() => {
					if (!ignore) fail(true);
				})
				.finally(() => {
					if (!ignore) wait(false);
				});
		}, 140);
		return () => {
			ignore = true;
			clearTimeout(timer);
		};
	}, [staff, filters, sort, desc, page]);
	if (!result)
		return (
			<p role="status">
				{failure
					? "Directory unavailable. Reopen this section to retry."
					: "Loading directory…"}
			</p>
		);
	const { rows, sums, all, count, config, size, choices } = result;
	const update = (k: string, v: string) => {
		filter({ ...filters, [k]: v });
		jump(0);
	};
	const columns = staff ? employeeColumns : customerColumns;
	const keys = Object.keys(columns) as Col[];
	const visibleKeys: Col[] = expanded
		? keys
		: staff
			? ["name", "code", "designation", "assigned", "completed", "status"]
			: ["name", "mobile", "visits", "bills", "received", "balance"];
	const names = columns as Record<Col, string>;
	const facets: Col[] = staff
		? ["status", "designation", "department", "employment"]
		: ["status", "segment"];
	async function csv() {
		let rows: DirectoryPage["rows"];
		try {
			const data = await api("operations/directory", {
				staff,
				filters,
				sort,
				desc,
				page,
				exportAll: true,
			});
			rows = unpackPage(data.page).rows;
		} catch {
			fail(true);
			return;
		}
		const quote = (v: string) =>
			`"${v.replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
		download(
			staff ? "staff.csv" : "customers.csv",
			new Blob(
				[
					"\ufeff" +
						[
							keys.map((k) => names[k]),
							...rows.map((r) =>
								keys.map((k) => {
									const v = r[k];
									return typeof v === "bigint" ? decimalValue(v) : String(v);
								}),
							),
						]
							.map((row) => row.map(quote).join(","))
							.join("\r\n"),
				],
				{ type: "text/csv" },
			),
		);
	}

	const controls = (k: string, label: string, choices: string[]) => (
		<label key={k}>
			{label}
			<select value={f(k)} onChange={(e) => update(k, e.target.value)}>
				<option value="">All</option>
				{[...new Set(choices.filter(Boolean))].map((x) => (
					<option key={x}>{x}</option>
				))}
			</select>
		</label>
	);
	return (
		<>
			<small>
				All {staff ? "employees" : "customers"} · {size}
			</small>
			<Cards
				data={
					staff
						? {
								Active: all.active,
								Archived: size - all.active,
								"Monthly payroll": rupees(all.salary),
								"Completed assignments": all.jobs,
								"Pending assignments": all.pending,
								"Attributed billing": rupees(all.revenue),
							}
						: {
								New: result.newCount,
								Returning: result.returnCount,
								"Total billed": rupees(all.bills),
								Paid: rupees(all.received),
								Outstanding: rupees(all.balance),
								"Average paid": rupees(all.received / BigInt(size || 1)),
								"Highest spend": result.high,
								"Most visits": result.frequent,
							}
				}
			/>
			<div className="row">
				<input
					type="search"
					aria-label="Search directory"
					placeholder="Search name, ID, phone, email or registration"
					value={f("query")}
					onChange={(e) => update("query", e.target.value)}
				/>
				<button type="button" onClick={add}>
					{staff ? "Add employee" : "Invite customer"}
				</button>
				<button type="button" className="quiet" onClick={csv}>
					Export CSV
				</button>
			</div>
			<details className="directoryFilters">
				<summary>
					Filters and sorting{" "}
					{Object.values(filters).filter(Boolean).length > 0 && "· Active"}
				</summary>
				<div className="filters">
					{facets.map((k) => controls(k, names[k], choices[k] || []))}
					{!staff && (
						<>
							{controls("payment", "Payment", ["Paid", "Outstanding"])}
							{controls(
								"category",
								"Purchase category",
								choices.category || [],
							)}
							<label>
								Brand or model
								<input
									value={f("vehicle")}
									onChange={(e) => update("vehicle", e.target.value)}
								/>
							</label>
							<label>
								Date field
								<select
									value={f("date")}
									onChange={(e) => update("date", e.target.value)}
								>
									<option>Last visit</option>
									<option>Registered</option>
								</select>
							</label>
						</>
					)}
					{["start", "end"].map((k) => (
						<label key={k}>
							{staff ? "Joining " : ""}
							{k === "start" ? "From" : "Through"}
							<input
								type="date"
								value={f(k)}
								onChange={(e) => update(k, e.target.value)}
							/>
						</label>
					))}
					<label>
						Sort by
						<select
							value={sort}
							onChange={(e) => {
								by(e.target.value as Col);
								jump(0);
							}}
						>
							{keys.map((k) => (
								<option key={k} value={k}>
									{names[k]}
								</option>
							))}
						</select>
					</label>
					<button
						type="button"
						className="quiet"
						onClick={() => {
							reverse(!desc);
							jump(0);
						}}
					>
						{desc ? "High → Low" : "Low → High"}
					</button>
					<button
						type="button"
						className="quiet"
						onClick={() => {
							filter({});
							jump(0);
							by(staff ? "name" : "bills");
							reverse(!staff);
						}}
					>
						Reset
					</button>
				</div>
			</details>
			{failure && (
				<p role="alert">Cannot refresh directory. Retry your search.</p>
			)}

			<div className="directoryBar">
				<h3>
					{staff ? "Employee" : "Customer"} directory · {count}
				</h3>
				<button
					type="button"
					className="quiet"
					aria-pressed={expanded}
					onClick={() => expand(!expanded)}
				>
					{expanded ? "Compact view" : "All columns"}
				</button>
			</div>
			<section
				aria-busy={pending}
				className="scrollTable"
				data-compact={!expanded}
				aria-label={staff ? "Employee directory" : "Customer directory"}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: support keyboard scrolling in wide tables.
				tabIndex={0}
			>
				<table>
					<thead>
						<tr>
							{visibleKeys.map((k) => (
								<th key={k}>
									<button
										type="button"
										onClick={() => {
											reverse(k === sort ? !desc : false);
											by(k);
											jump(0);
										}}
									>
										{names[k]} {k === sort ? (desc ? "↓" : "↑") : ""}
									</button>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map((r) => (
							<tr key={r.id} onClick={() => open(r.id)}>
								{visibleKeys.map((k) => (
									<td data-title={names[k]} key={k}>
										{k === "name" ? (
											<button type="button">
												{r.image && (
													<Photo
														name={r.name}
														image={`data:image/jpeg;base64,${r.image}`}
													/>
												)}
												{r.name} ↗
											</button>
										) : (
											display(r[k])
										)}
									</td>
								))}
							</tr>
						))}
					</tbody>
					<tfoot>
						<tr>
							<td colSpan={visibleKeys.length}>
								Filtered · {count}{" "}
								{staff
									? `employees · Payroll ${rupees(sums.salary)} · Revenue ${rupees(sums.revenue)}`
									: `customers · Billed ${rupees(sums.bills)} · Paid ${rupees(sums.received)} · Outstanding ${rupees(sums.balance)}`}
							</td>
						</tr>
					</tfoot>
				</table>
			</section>
			{!count && <p>No matching records.</p>}
			<div className="row">
				<button
					type="button"
					className="quiet"
					disabled={!page}
					onClick={() => jump(page - 1)}
				>
					Previous
				</button>
				Page {page + 1} of {Math.max(1, Math.ceil(count / 15))}
				<button
					type="button"
					className="quiet"
					disabled={(page + 1) * 15 >= count}
					onClick={() => jump(page + 1)}
				>
					Next
				</button>
			</div>
			{!staff && (
				<details>
					<summary>Loyalty settings</summary>
					<p>
						Inactive takes priority. Two visits qualify for returning status.
						VIP also requires the paid threshold.
					</p>
					<form
						className="filters"
						onSubmit={(e) => {
							const d = values(e);
							save({
								kind: "loyalty",
								day: today(),
								vip: d.vip,
								regular: Number(d.regular),
								inactive: Number(d.inactive),
							});
						}}
					>
						<label>
							VIP paid ₹
							<input
								required
								type="number"
								min="0"
								name="vip"
								defaultValue={config?.kind === "loyalty" ? config.vip : 100000}
							/>
						</label>
						<label>
							Regular visits
							<input
								required
								type="number"
								min="2"
								name="regular"
								defaultValue={config?.kind === "loyalty" ? config.regular : 3}
							/>
						</label>
						<label>
							Inactive after days
							<input
								required
								type="number"
								min="1"
								name="inactive"
								defaultValue={
									config?.kind === "loyalty" ? config.inactive : 180
								}
							/>
						</label>
						<button type="submit">Save thresholds</button>
					</form>
				</details>
			)}
		</>
	);
}
function Detail({
	a,
	w,
	save,
	back,
}: {
	a: Person;
	w: Workspace;
	save: Save;
	back: () => void;
}) {
	const staff = a.kind === "staff",
		r = summary(a, w);
	const open = estimates(w, a.id);
	const [tab, go] = useState("Overview");
	const tabs = staff
		? ["Overview", "Edit profile", "Work history", "Performance", "Payroll"]
		: [
				"Overview",
				"Edit profile",
				"Vehicles",
				"Invoices",
				"Service history",
				"Activity",
			];
	return (
		<>
			<div className="row profileActions">
				<button type="button" className="quiet" onClick={back}>
					← {staff ? "Employees" : "Customers"}
				</button>
				<small>
					{r.code} · {r.status}
				</small>
				<button
					type="button"
					className="quiet"
					onClick={() => {
						if (
							confirm(
								a.active
									? "Archive this account and revoke sign-in? History will be retained."
									: "Restore this account?",
							)
						)
							save(
								{ id: a.id, kind: a.kind, active: !a.active },
								"accounts/toggle",
							);
					}}
				>
					{a.active ? "Archive" : "Restore"}
				</button>
			</div>
			<h2>{a.name}</h2>
			<p>{[a.email, r.mobile].filter(Boolean).join(" · ")}</p>
			<strong>
				{staff ? "Attributed work" : "Total work"} ·{" "}
				{rupees((staff ? r.revenue : r.bills) + open.amount)}
			</strong>
			<p>
				Includes {rupees(open.amount)} in unbilled catalogue estimates
				{open.missing > 0 && " · " + open.missing + " unpriced"}
			</p>
			<Cards
				data={
					staff
						? {
								"Current net pay": rupees(r.salary),
								Completed: r.completed,
								Pending: r.Pending,
								Direct: rupees(r.direct),
								Assisted: rupees(r.assisted),
								Revenue: rupees(r.revenue),
							}
						: {
								Loyalty: r.segment,
								"Visit days": r.visits,
								Jobs: w.entries.filter(
									(e) => e.kind === "job" && e.person === a.id,
								).length,
								Billed: rupees(r.bills),
								Paid: rupees(r.received),
								Outstanding: rupees(r.balance),
							}
				}
			/>
			<div className="choices">
				{tabs.map((k) => (
					<button
						type="button"
						key={k}
						aria-pressed={tab === k}
						onClick={() => go(k)}
					>
						{k}
					</button>
				))}
			</div>
			{tab === "Overview" ? (
				<>
					{src(a) && (
						<div className="thumbs">
							<Photo image={src(a)} name={a.name} />
						</div>
					)}
					<dl>
						{Object.entries(labels(staff)).map(([k, v]) => (
							<div key={k}>
								<dt>{v}</dt>
								<dd>{String(a.profile[k as keyof Profile] || "—")}</dd>
							</div>
						))}
					</dl>
					{staff ? (
						<p>
							Role · {a.role} · {a.permissions.join(", ")}
						</p>
					) : (
						<p>
							Last visit · {r.last || "—"} · Registered ·{" "}
							{r.registered || "Unknown"}
						</p>
					)}
				</>
			) : tab === "Edit profile" || tab === "Vehicles" ? (
				<Edit key={tab} a={a} save={save} done={() => go("Overview")} />
			) : (
				<History key={tab} w={w} a={a} r={r} tab={tab} save={save} />
			)}
		</>
	);
}
function labels(staff: boolean) {
	return {
		code: staff ? "Employee ID" : "Customer ID",
		name: "Full name",
		mobile: "Mobile",
		address: "Address",
		...(staff
			? {
					joined: "Joining date",
					emergency: "Emergency contact",
					designation: "Designation",
					department: "Department",
					employment: "Employment type",
					manager: "Reporting manager",
					salary: "Basic salary ₹",
					allowances: "Allowances ₹",
					commission: "Incentives & commission ₹",
					deductions: "Deductions ₹",
				}
			: { gstin: "GSTIN", joined: "Registration date (legacy)" }),
		notes: "Internal notes",
	};
}
function Edit({ a, save, done }: { a: Person; save: Save; done: () => void }) {
	const [data, set] = useState(a.profile),
		[error, report] = useState(""),
		[busy, lock] = useState(false);
	const staff = a.kind === "staff";
	const validPay = [
		data.salary,
		data.allowances,
		data.commission,
		data.deductions,
	].every((v) => /^\d{1,10}(\.\d{1,2})?$/.test(v));
	const net = staff && validPay ? netPay(data) : null;
	return (
		<form
			onSubmit={async (e) => {
				e.preventDefault();
				if (staff && (net === null || net < 0)) {
					report(
						"Check salary amounts and deductions. Use up to two decimal places.",
					);
					return;
				}
				if (
					await save({
						kind: "profile",
						person: a.id,
						data,
						version: a.version,
					})
				)
					done();
			}}
		>
			<div className="fields">
				{Object.entries(labels(staff)).map(([k, v]) => {
					const cash = [
						"salary",
						"allowances",
						"commission",
						"deductions",
					].includes(k);
					return (
						<label key={k}>
							{v}
							<input
								required={cash || k === "name" || k === "code"}
								type={cash ? "number" : k === "joined" ? "date" : "text"}
								min={cash ? "0" : undefined}
								step={cash ? "0.01" : undefined}
								value={String(data[k as keyof Profile])}
								onChange={(e) =>
									set({
										...data,
										[k]: cash
											? e.target.value.replace(/^0+(?=\d)/, "")
											: e.target.value,
									})
								}
							/>
						</label>
					);
				})}
			</div>
			{staff ? (
				<>
					{eligibleOrderStaff(a.role) && (
						<label>
							<span>
								<input
									style={{ width: "auto", minHeight: 0 }}
									type="checkbox"
									checked={Boolean(data.orderAdmin)}
									onChange={(e) =>
										set({ ...data, orderAdmin: e.target.checked })
									}
								/>{" "}
								Order administration · place orders for customers
							</span>
						</label>
					)}
					<div className="record" aria-live="polite">
						<b>
							Monthly net pay ·{" "}
							{net === null || net < 0 ? "Check amounts" : rupees(net)}
						</b>
						<p>
							Basic salary + allowances + incentives − deductions. Saving
							changes affects new payslips only.
						</p>
					</div>
					<label>
						Profile photo
						<input
							type="file"
							accept="image/png,image/jpeg,image/webp"
							onChange={async (e) => {
								const f = e.target.files?.[0];
								if (!f) return;
								lock(true);
								try {
									const image = await compress(f);
									set((p) => ({ ...p, image }));
									report("");
								} catch {
									report("Choose a smaller photo.");
								} finally {
									lock(false);
								}
							}}
						/>
					</label>
					{error && <p role="alert">{error}</p>}
				</>
			) : (
				<>
					{data.vehicles.map((v, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: Unsaved rows are fully controlled by the parent form.
						<div className="filters" key={`car-${i}`}>
							{Object.entries({
								registration: "Registration",
								make: "Brand",
								model: "Model",
								variant: "Variant",
								year: "Year",
								colour: "Colour",
							}).map(([k, l]) => (
								<label key={k}>
									{l}
									<input
										required={k === "registration"}
										value={v[k as keyof typeof v]}
										onChange={(e) =>
											set({
												...data,
												vehicles: data.vehicles.map((item, n) =>
													n === i ? { ...item, [k]: e.target.value } : item,
												),
											})
										}
									/>
								</label>
							))}
							<button
								type="button"
								className="quiet"
								onClick={() =>
									set({
										...data,
										vehicles: data.vehicles.filter((_, n) => n !== i),
									})
								}
							>
								Remove
							</button>
						</div>
					))}
					<button
						type="button"
						className="quiet"
						onClick={() =>
							set({
								...data,
								vehicles: [
									...data.vehicles,
									{
										registration: "",
										make: "",
										model: "",
										variant: "",
										year: "",
										colour: "",
									},
								],
							})
						}
					>
						Add vehicle
					</button>
				</>
			)}
			<button disabled={busy} type="submit">
				Save profile
			</button>
		</form>
	);
}

function Overview({ w }: { w: Workspace }) {
	const [from, start] = useState(""),
		[to, end] = useState("");
	const range = w.entries.filter(
		(e) => (!from || e.day >= from) && (!to || e.day <= to),
	);
	const open = estimates(w, "", from, to);
	const bills = range.filter((e) => e.kind === "invoice");
	const jobs = w.entries.filter((e) => e.kind === "job");
	const complete = new Set(
		w.entries.flatMap((e) => (e.kind === "complete" ? [e.reference] : [])),
	);
	const billed = bills.reduce(
		(n, e) => n + (e.kind === "invoice" ? totalBill(e.lines) : BigInt(0)),
		BigInt(0),
	);
	const received = bills.reduce((n, e) => n + paid(w.entries, e.id), BigInt(0));
	const customers = w.people
		.filter((a) => a.kind === "customer")
		.map((a) => summary(a, w))
		.sort((a, b) => (a.received > b.received ? -1 : 1));
	const months = [...new Set(bills.map((e) => e.day.slice(0, 7)))]
		.sort()
		.slice(-12);
	const amounts = months.map((m) =>
		bills.reduce(
			(n, e) =>
				n +
				(e.kind === "invoice" && e.day.startsWith(m)
					? totalBill(e.lines)
					: BigInt(0)),
			BigInt(0),
		),
	);
	return (
		<>
			<div className="row reportHead">
				<h2>Business overview</h2>
				<div className="filters">
					<label>
						From
						<input
							type="date"
							value={from}
							onChange={(e) => start(e.target.value)}
						/>
					</label>
					<label>
						Through
						<input
							type="date"
							min={from}
							value={to}
							onChange={(e) => end(e.target.value)}
						/>
					</label>
					<button
						className="quiet"
						type="button"
						onClick={() => {
							start("");
							end("");
						}}
					>
						All dates
					</button>
				</div>
			</div>
			<Cards
				data={{
					"Total work": rupees(billed + open.amount),
					"Awaiting invoice": rupees(open.amount),
					Invoices: bills.length,
					Billed: rupees(billed),
					Received: rupees(received),
					Outstanding: rupees(billed - received),
				}}
			/>
			<div className="fields">
				<div className="record">
					<p>
						Estimates use current prices and job dates. Bills use invoice dates.{" "}
						{open.missing > 0 &&
							open.missing + " jobs without a matching price excluded."}
					</p>
					<h3>Monthly billing</h3>
					{!months.length && (
						<p>
							No invoices in this period. Use Billing to record your first bill.
						</p>
					)}
					<BillingChart months={months} amounts={amounts} />
				</div>
				<div className="record">
					<h3>Top customers · lifetime paid</h3>
					{!customers.some((c) => c.received > 0) && (
						<p>Customer rankings appear after the first payment.</p>
					)}
					{customers
						.filter((c) => c.received > 0)
						.slice(0, 5)
						.map((c) => (
							<div className="row" key={c.code}>
								<span>
									{c.name} · {c.segment}
								</span>
								<b>{rupees(c.received)}</b>
							</div>
						))}
				</div>
			</div>
			<small>Showroom · all time</small>
			<Cards
				data={{
					Customers: customers.length,
					"Active employees": w.people.filter(
						(x) => x.active && x.kind === "staff",
					).length,
					"Completed jobs": complete.size,
					"Pending jobs": jobs.length - complete.size,
				}}
			/>
			<h3>Upcoming reminders</h3>
			{!w.entries.some(
				(e) => e.kind === "activity" && e.reminder >= today(),
			) && <p>No upcoming service reminders.</p>}
			{w.entries
				.filter((e) => e.kind === "activity" && e.reminder >= today())
				.map(
					(e) =>
						e.kind === "activity" && (
							<p key={e.id}>
								{e.reminder} · {w.people.find((p) => p.id === e.person)?.name} ·{" "}
								{e.vehicle} · {e.notes}
							</p>
						),
				)}
		</>
	);
}
