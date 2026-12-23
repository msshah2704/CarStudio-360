import {
	allocation,
	cents,
	netPay,
	paid,
	totalBill,
	type Entry,
	type Person,
	type Workspace,
} from "./operations";
export type Job = Extract<Entry, { kind: "job" }>;
export const today = () =>
	new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Kolkata",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
export const number = (s: bigint) => Number(s) / 100;
export function summary(a: Person, w: Workspace) {
	const { entries } = w;
	const invoices = entries.filter(
		(e) => e.kind === "invoice" && e.person === a.id,
	);
	const payments = entries.filter((e) => e.kind === "payment");
	const jobs = entries.filter(
		(e) =>
			e.kind === "job" &&
			(e.lead === a.id ||
				e.assistant === a.id ||
				e.workers?.includes(a.id) ||
				e.person === a.id),
	);
	const completed = jobs.filter((j) =>
		entries.some((e) => e.kind === "complete" && e.reference === j.id),
	);
	const bills = invoices.reduce(
		(n, e) => n + (e.kind === "invoice" ? totalBill(e.lines) : BigInt(0)),
		BigInt(0),
	);
	const received = invoices.reduce(
		(n, e) => n + paid(payments, e.id),
		BigInt(0),
	);
	const visits = new Set(
		[
			...jobs,
			...invoices,
			...entries.filter(
				(e) =>
					e.kind === "activity" && e.person === a.id && e.category === "Visit",
			),
		].map((e) => e.day),
	);
	const last = [...visits].sort().at(-1) || "";
	const config = entries.filter((e) => e.kind === "loyalty").at(-1);
	const limits =
		config?.kind === "loyalty"
			? config
			: { regular: 3, vip: "100000", inactive: 180 };
	const segment =
		!a.active ||
		(last &&
			Date.parse(today()) - Date.parse(last) > limits.inactive * 86400000)
			? "Inactive"
			: visits.size < 2
				? "New"
				: received >= cents(limits.vip)
					? "VIP"
					: visits.size >= limits.regular
						? "Regular"
						: "Returning";
	const revenue = jobs.flatMap((j) => {
		if (j.kind !== "job" || j.workers?.includes(a.id)) return [];
		return entries.flatMap((i) => {
			if (i.kind !== "invoice" || i.reference !== j.id) return [];
			const { direct, assisted } = allocation(totalBill(i.lines), j.share);
			return [
				{
					day: i.day,
					id: i.id,
					number: i.number,
					amount: j.lead === a.id ? direct : assisted,
					role: j.lead === a.id ? "Direct" : "Assisted",
				},
			];
		});
	});
	const direct = revenue.reduce(
		(n, r) => n + (r.role === "Direct" ? r.amount : BigInt(0)),
		BigInt(0),
	);
	const assisted = revenue.reduce(
		(n, r) => n + (r.role === "Assisted" ? r.amount : BigInt(0)),
		BigInt(0),
	);
	const p = a.profile;
	return {
		a,
		code: p.code,
		name: a.name,
		email: a.email,
		mobile: p.mobile,
		designation: p.designation,
		department: p.department,
		employment: p.employment,
		joined: p.joined,
		registered: a.registered || p.joined,
		salary: netPay(p),
		assigned: jobs.length,
		completed: completed.length,
		Pending: jobs.length - completed.length,
		revenue: direct + assisted,
		direct,
		assisted,
		breakdown: revenue,
		vehicles: p.vehicles
			.map((v) =>
				[v.registration, v.make, v.model, v.year, v.variant].join(" "),
			)
			.join(", "),
		visits: visits.size,
		invoices: invoices.length,
		bills,
		received,
		balance: bills - received,
		last,
		segment,
		status: a.active ? "Active" : "Archived",
		categories: invoices.flatMap((i) =>
			i.kind === "invoice" ? i.lines.map((l) => l.category) : [],
		),
	};
}
export type Summary = ReturnType<typeof summary>;
export const employeeColumns = {
	code: "Employee ID",
	name: "Name",
	mobile: "Mobile",
	designation: "Designation",
	department: "Department",
	joined: "Joining date",
	employment: "Type",
	salary: "Monthly pay",
	assigned: "Assigned",
	completed: "Completed",
	Pending: "Pending",
	direct: "Direct",
	assisted: "Assisted",
	revenue: "Revenue",
	status: "Status",
};
export const customerColumns = {
	code: "Customer ID",
	name: "Name",
	mobile: "Mobile",
	email: "Email",
	vehicles: "Vehicles",
	visits: "Visits",
	invoices: "Bills",
	bills: "Billed",
	received: "Paid",
	balance: "Outstanding",
	last: "Last visit",
	registered: "Registered",
	segment: "Loyalty",
	status: "Status",
};
export type Col = keyof typeof employeeColumns | keyof typeof customerColumns;
export function totals(rows: Summary[]) {
	const zero = BigInt(0);
	return rows.reduce(
		(s, r) => ({
			bills: s.bills + r.bills,
			received: s.received + r.received,
			balance: s.balance + r.balance,
			salary: s.salary + (r.a.active ? r.salary : zero),
			jobs: s.jobs + r.completed,
			pending: s.pending + r.Pending,
			revenue: s.revenue + r.revenue,
			active: s.active + Number(r.a.active),
		}),
		{
			bills: zero,
			received: zero,
			balance: zero,
			salary: zero,
			jobs: 0,
			pending: 0,
			revenue: zero,
			active: 0,
		},
	);
}

export function directoryPage(
	w: Workspace,
	{
		staff,
		filters,
		sort,
		desc,
		page,
		exportAll,
	}: {
		staff: boolean;
		filters: Record<string, string>;
		sort: Col;
		desc: boolean;
		page: number;
		exportAll: boolean;
	},
) {
	const list = w.people
		.filter((p) => p.kind === (staff ? "staff" : "customer"))
		.map((p) => summary(p, w));
	const all = totals(list);
	const f = (k: string) => filters[k] || "";
	const facets: Col[] = staff
		? ["status", "designation", "department", "employment"]
		: ["status", "segment"];
	const rows = list
		.filter((r) => {
			const date = staff
				? r.joined
				: f("date") === "Registered"
					? r.registered
					: r.last;
			return (
				[
					r.code,
					r.mobile,
					r.name,
					r.email,
					r.vehicles,
					r.department,
					r.designation,
				]
					.join(" ")
					.toLowerCase()
					.includes(f("query").trim().toLowerCase()) &&
				facets.every((k) => !f(k) || r[k] === f(k)) &&
				(!f("start") || date >= f("start")) &&
				(!f("end") || (date && date <= f("end"))) &&
				(!f("payment") ||
					(f("payment") === "Outstanding"
						? r.balance > 0
						: r.balance === BigInt(0) && r.invoices > 0)) &&
				(!f("category") || r.categories.includes(f("category"))) &&
				(!f("vehicle") ||
					r.vehicles.toLowerCase().includes(f("vehicle").toLowerCase()))
			);
		})
		.sort((a, b) => {
			const x = a[sort],
				y = b[sort];
			return (
				(desc ? -1 : 1) *
				(typeof x === "string" || typeof y === "string"
					? String(x).localeCompare(String(y), undefined, { numeric: true })
					: x < y
						? -1
						: x > y
							? 1
							: 0)
			);
		});
	const sums = totals(rows);
	const top = (k: "visits" | "received") =>
		list.filter((r) => r[k] > 0).sort((a, b) => (a[k] > b[k] ? -1 : 1))[0]
			?.name || "—";

	const choices: Record<string, string[]> = {};
	for (const k of facets)
		choices[k] = [...new Set(list.map((r) => String(r[k])))];
	choices.category = [...new Set(list.flatMap((r) => r.categories))];
	return {
		all,
		sums,
		choices,
		count: rows.length,
		size: list.length,
		high: top("received"),
		frequent: top("visits"),
		newCount: list.filter((r) => r.segment === "New").length,
		returnCount: list.filter((r) => r.visits > 1).length,
		config: w.entries.filter((e) => e.kind === "loyalty").at(-1),
		rows: (exportAll ? rows : rows.slice(page * 15, page * 15 + 15)).map(
			({ a, breakdown, categories, ...r }) => ({
				...r,
				id: a.id,
				image: exportAll ? "" : a.profile.image,
			}),
		),
	};
}
export type DirectoryPage = ReturnType<typeof directoryPage>;
export function packPage(page: DirectoryPage) {
	return JSON.stringify(page, (_, v) =>
		typeof v === "bigint" ? { paise: String(v) } : v,
	);
}
export function unpackPage(page: string): DirectoryPage {
	return JSON.parse(page, (_, v) =>
		v && typeof v === "object" && typeof v.paise === "string"
			? BigInt(v.paise)
			: v,
	);
}
