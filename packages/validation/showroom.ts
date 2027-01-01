import { z } from "zod";
import { cents, decimalValue } from "./operations";
export const events = [
	"Created",
	"Assigned",
	"Reassigned",
	"Removed",
	"Task completed",
	"Completed",
	"Quotation",
] as const;
export const channels = ["Email", "SMS", "WhatsApp"] as const;
export const categories = [
	"Individual",
	"Business",
	"Dealership",
	"Showroom partner",
	"Other",
] as const;
const id = z.uuid(),
	text = z.string().trim().max(180),
	required = text.min(1),
	note = z.string().trim().max(1500).default(""),
	cash = z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,2})?$/),
	revision = z.int().nonnegative(),
	via = z.array(z.enum(channels)).max(3);
export const partner = z
	.strictObject({
		type: z.enum(categories),
		name: required,
		company: text,
		brand: text,
		branch: text,
		contact: text,
		mobile: z.string().regex(/^[+() 0-9-]{6,25}$/),
		whatsapp: text,
		email: z.email().or(z.literal("")),
		address: text,
		notes: note,
		active: z.boolean(),
	})
	.refine(
		(p) =>
			!["Dealership", "Showroom partner"].includes(p.type) ||
			(p.branch && p.company),
	);
export const deliveryPolicy = z.strictObject({
	accountEmail: z.boolean(),
	assignmentEmail: z.boolean(),
	completionEmail: z.boolean(),
	assignmentPush: z.boolean(),
});
export const inboxOnly = {
	accountEmail: false,
	assignmentEmail: false,
	completionEmail: false,
	assignmentPush: false,
};
// Only browser push providers. Never let a subscription select an arbitrary network target.
export const browserSubscription = z.strictObject({
	endpoint: z
		.string()
		.max(1500)
		.regex(
			/^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm\/send|wp)|updates\.push\.services\.mozilla\.com\/wpush\/v[12]|web\.push\.apple\.com)\/[A-Za-z0-9_:-]+$/,
		),
	keys: z.strictObject({
		auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
		p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
	}),
});
export const actions = z.discriminatedUnion("action", [
	z.strictObject({
		action: z.literal("deliveryPolicy"),
		policy: deliveryPolicy,
	}),
	z.strictObject({
		action: z.literal("notifyPush"),
		token: z
			.string()
			.min(40)
			.max(2048)
			.regex(/^[A-Za-z0-9_:-]+$/)
			.or(browserSubscription)
			.nullable(),
	}),
	z.strictObject({
		action: z.literal("partner"),
		id: id.optional(),
		data: partner,
	}),
	z.strictObject({ action: z.literal("attach"), job: id, partner: id }),
	z.strictObject({
		action: z.enum([
			"propose",
			"approve",
			"pay",
			"hold",
			"cancel",
			"decline",
			"refund",
			"cancelOrder",
		]),
		job: id,
		revision,
		request: id,
		amount: cash.optional(),
		rate: cash.optional(),
		notes: note,
		reference: required.optional(),
		method: required.optional(),
		date: z.iso.date().optional(),
	}),
	z.strictObject({
		action: z.literal("task"),
		job: id,
		worker: id,
		revision,
		description: z.string().trim().min(1).max(3000),
		status: z.enum(["Assigned", "In progress", "Completed", "Cancelled"]),
	}),
	z.strictObject({
		action: z.literal("read"),
		id: id.optional(),
		seen: z.boolean(),
	}),
	z.strictObject({
		action: z.literal("settings"),
		event: z.enum(events),
		via,
		template: z.string().trim().max(1000),
	}),
	z.strictObject({ action: z.literal("consent"), via }),
	z.strictObject({
		action: z.literal("quote"),
		id,
		customer: id,
		vehicle: required,
		vehicleId: required,
		lines: z
			.array(
				z.strictObject({
					id: required,
					name: required,
					quantity: z.int().min(1).max(99),
					price: cash,
					category: text,
					tax: cash,
					warranty: text,
				}),
			)
			.min(1)
			.max(60),
	}),
	z.strictObject({
		action: z.literal("send"),
		id,
		request: id,
		via: via.min(1),
	}),
	z.strictObject({ action: z.literal("manual"), id, request: id }),
	z.strictObject({ action: z.literal("revoke"), id }),
	z.strictObject({ action: z.literal("retry"), id }),
]);
export function commission(base: string, rate: string) {
	return decimalValue(
		(cents(base) * cents(rate) + BigInt(5000)) / BigInt(10000),
	);
}
export const defaults = (event: string) => ({
	via: ["Created", "Completed", "Task completed"].includes(event)
		? ["Email"]
		: [],
	template: "",
});
export function renderMessage(
	template: string,
	fields: Record<string, string>,
	fallback: string,
) {
	return template
		? template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
				Object.hasOwn(fields, key) ? fields[key] : "",
			)
		: fallback;
}
export function quoteMessage(
	data: {
		customer: string;
		showroom: string;
		vehicle: string;
		total: string;
		lines: { name: string; quantity: number }[];
		contact: string;
	},
	id: string,
	template: string,
	origin: string,
) {
	const fields = {
		customer_name: data.customer,
		showroom_name: data.showroom,
		vehicle_name: data.vehicle,
		quotation_amount: "₹" + data.total,
		quotation_id: id,
		service_name: data.lines.map((l) => l.name + " × " + l.quantity).join(", "),
		secure_link: origin + "/customer?quote=" + id,
		showroom_contact: data.contact,
	};
	return renderMessage(
		template,
		fields,
		`Hello ${data.customer}, your ${data.vehicle} quotation from ${data.showroom} is ready.\n${fields.service_name}\nEstimate ₹${data.total} · ${id}\nSign in to view and download your PDF: ${fields.secure_link}\n${data.contact}`,
	);
}
