import { z } from "zod";
const short = z.string().trim().max(160).default("");
const note = z.string().trim().max(3000).default("");
const title = z.string().trim().min(1).max(160);
const image = z
	.string()
	.regex(/^\/9j\/[a-zA-Z0-9+/]+=*$/)
	.max(88000)
	.or(z.literal(""))
	.default("");
const url = z
	.url({ protocol: /^https$/ })
	.max(900)
	.or(z.literal(""))
	.default("");
const phone = z
	.string()
	.trim()
	.regex(/^[0-9()+ -]{6,25}$/)
	.or(z.literal(""))
	.default("");
const email = z.email().or(z.literal("")).default("");
export const siteFields = z.strictObject({
	type: z.enum(["about", "contact", "image"]),
	title,
	description: note,
	history: note,
	mission: note,
	vision: note,
	showroom: short,
	seoTitle: short,
	seoDescription: short,
	image,
	alt: short,
	category: short,
	featured: z.boolean().default(false),
	position: z.int().min(0).default(0),
	mobile: phone,
	secondary: phone,
	whatsapp: phone,
	email,
	alternate: email,
	address: note,
	map: url,
	coordinates: short,
	hours: short,
	holidays: short,
	instagram: url,
	facebook: url,
	youtube: url,
});
export type Content = z.output<typeof siteFields>;
export type PageRecord = {
	id: string;
	draft: Content;
	published: Content | null;
	version: number;
};
export const siteAction = z.strictObject({
	id: z.union([z.uuid(), z.literal("about"), z.literal("contact")]),
	version: z.int().nonnegative(),
	action: z.enum(["save", "publish", "unpublish", "delete"]),
	data: siteFields,
});
const cash = z.string().regex(/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/);
export function cents(value: string) {
	const [a, b = ""] = value.split(".");
	return BigInt(a) * BigInt(100) + BigInt(b.padEnd(2, "0"));
}
export function decimalValue(n: bigint) {
	return `${n / BigInt(100)}.${String(n % BigInt(100)).padStart(2, "0")}`;
}
export function rupees(n: bigint) {
	return `₹${(n / BigInt(100)).toLocaleString("en-IN")}.${String(n % BigInt(100)).padStart(2, "0")}`;
}
const day = z.iso.date();
const date = day.or(z.literal("")).default("");
const amount = cash.default("0");
const person = z.uuid();
const vehicle = z.strictObject({
	registration: title,
	make: short,
	model: short,
	variant: short,
	year: short,
	colour: short,
});
export const profile = z.strictObject({
	orderAdmin: z.boolean().optional(),
	code: title,
	name: title,
	mobile: phone,
	address: note,
	notes: note,
	joined: date,
	emergency: short,
	department: short,
	designation: short,
	employment: short,
	manager: short,
	salary: amount,
	allowances: amount,
	commission: amount,
	deductions: amount,
	image,
	gstin: short,
	vehicles: z.array(vehicle).max(40).default([]),
});
export type Profile = z.output<typeof profile>;
const line = z.strictObject({
	name: title,
	category: short,
	quantity: z.int().positive().max(9999),
	price: cash,
	tax: amount,
	warranty: short,
});
const workerIds = z
	.array(person)
	.refine((ids) => new Set(ids).size === ids.length);
export const teamChange = z.strictObject({
	kind: z.literal("workers"),
	job: person,
	revision: z.int().nonnegative(),
	workers: workerIds,
});
const job = z.strictObject({
	kind: z.literal("job"),
	person,
	day,
	vehicle: title,
	service: title,
	lead: person,
	workers: workerIds.optional(),
	assistant: person.or(z.literal("")),
	share: z.int().min(0).max(100),
	notes: note,
});
const invoice = z.strictObject({
	kind: z.literal("invoice"),
	person,
	day,
	number: title,
	vehicle: title,
	reference: person.or(z.literal("")),
	lines: z.array(line).min(1).max(60),
	taxType: z.enum(["GST", "Non-GST"]),
	notes: note,
});
export const operation = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("profile"),
		person,
		data: profile,
		version: z.int().nonnegative(),
	}),
	job,
	invoice,
	z.strictObject({
		kind: z.literal("complete"),
		reference: person,
		day,
		billingLines: z.array(line).min(1).max(60).optional(),
	}),
	z.strictObject({
		kind: z.literal("payment"),
		reference: person,
		day,
		amount: cash,
		method: title,
		receipt: short,
	}),
	z.strictObject({
		kind: z.literal("payslip"),
		person,
		day,
		month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
	}),
	z.strictObject({ kind: z.literal("paid"), reference: person, day }),
	z.strictObject({
		kind: z.literal("activity"),
		person,
		day,
		category: title,
		notes: title,
		vehicle: short,
		reminder: date,
	}),
	z.strictObject({
		kind: z.literal("loyalty"),
		day,
		vip: cash,
		regular: z.int().positive(),
		inactive: z.int().positive(),
	}),
]);
export type Command = z.output<typeof operation>;
export type Person = {
	id: string;
	kind: "customer" | "staff";
	active: boolean;
	email: string;
	name: string;
	role: string;
	version: number;
	registered: string | null;
	profile: Profile;
	permissions: string[];
};
export type Snapshot = {
	name: string;
	email: string;
	address: string;
	mobile: string;
	gstin: string;
	code: string;
	showroom: string;
	businessAddress: string;
	businessPhone: string;
};
export type Entry = (
	| Exclude<Command, { kind: "profile" }>
	| {
			kind: "salary";
			person: string;
			day: string;
			salary: string;
			commission: string;
			allowances: string;
			deductions: string;
	  }
) & {
	id: string;
	teamRevision?: number;
	total?: string;
	estimate?: string;
	draftLines?: z.infer<typeof line>[];
	snapshot?: Snapshot;
	pay?: Pick<Profile, "salary" | "allowances" | "commission" | "deductions">;
};
export type Workspace = { people: Person[]; entries: Entry[] };
export type Invoice = Extract<Entry, { kind: "invoice" }>;
export function totalBill(lines: Invoice["lines"]) {
	return lines.reduce(
		(n, l) => n + BigInt(l.quantity) * cents(l.price) + cents(l.tax),
		BigInt(0),
	);
}
export function netPay(
	d: Pick<Profile, "salary" | "allowances" | "commission" | "deductions">,
) {
	return (
		cents(d.salary) +
		cents(d.allowances) +
		cents(d.commission) -
		cents(d.deductions)
	);
}
export function paid(entries: Entry[], id: string) {
	return entries.reduce(
		(n, e) =>
			e.kind === "payment" && e.reference === id ? n + cents(e.amount) : n,
		BigInt(0),
	);
}
export function allocation(n: bigint, share: number) {
	const assisted = (n * BigInt(share)) / BigInt(100);
	return { direct: n - assisted, assisted };
}

// Inventory is the default account role for newly created staff.
export function eligibleOrderStaff(role: string) {
	return ["Inventory", "Sales", "Manager"].includes(role);
}
export const customerOrder = z.strictObject({
	request: z.uuid().optional(),
	partner: z.uuid().optional(),
	person,
	vehicle: title,
	items: z
		.array(z.strictObject({ name: title, quantity: z.int().min(1).max(99) }))
		.min(1)
		.max(60),
});
