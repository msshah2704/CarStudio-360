import {
	allocation,
	decimalValue,
	cents,
	rupees,
	type Workspace,
	type Invoice,
} from "../../../packages/validation/operations";
import { api } from "./studio-api";

type Product = {
	name: string;
	price: string;
	installation: string;
	category?: string;
};
type Vehicle = {
	id: string;
	make: string;
	model: string;
	variant: string;
	year: string;
	colour: string;
};
type Order = {
	vehicle: string;
	service: string;
	estimate?: string;
	draftLines?: Invoice["lines"];
};
export function quote(
	service: string,
	products: Product[],
	lines: Invoice["lines"] = [],
) {
	let sum = BigInt(0);
	for (const line of service.split(/(?<= × \d{1,2}), /)) {
		const match = /^(.+) × ([1-9]\d?)$/.exec(line);
		if (!match) return;
		const matches = products.filter(
			(p) =>
				p.name === match[1] ||
				(/ppf|paint protection film/i.test(p.name) &&
					match[1].startsWith(p.name + " · ")),
		);
		if (matches.length !== 1) return;
		const p = matches[0];
		const unit = cents(p.price) + cents(p.installation);
		lines.push({
			name: match[1],
			category: p.category ?? "",
			quantity: Number(match[2]),
			price: decimalValue(unit),
			tax: "0",
			warranty: "",
		});
		sum += unit * BigInt(match[2]);
	}
	return decimalValue(sum);
}
// Orders contain descriptions, not historical prices. Only quote complete, unique matches.
export async function priceOrders(orders: Order[]) {
	const pending = orders.filter((o) => o.service.includes(" × "));
	if (!pending.length) return;
	const cars: Vehicle[] = await api("studio").catch(() => []);
	const labels = [...new Set(pending.map((o) => o.vehicle))];
	async function worker() {
		while (labels.length) {
			const label = labels.pop();
			const matches = cars.filter(
				(c) =>
					[c.make, c.model, c.variant, c.year, c.colour]
						.filter(Boolean)
						.join(" ") === label,
			);
			if (matches.length !== 1) continue;
			const products: Product[] = await api(
				"studio?vehicle=" + matches[0].id,
			).catch(() => []);
			for (const o of pending)
				if (o.vehicle === label) {
					const lines: Invoice["lines"] = [];
					o.estimate = quote(o.service, products, lines);
					if (o.estimate !== undefined) o.draftLines = lines;
				}
		}
	}
	await Promise.all(Array.from({ length: 4 }, worker));
}
export function unbilled(w: Workspace) {
	const linked = new Set(
		w.entries.flatMap((e) => (e.kind === "invoice" ? [e.reference] : [])),
	);
	return w.entries
		.filter((e) => e.kind === "job")
		.filter((j) => !linked.has(j.id));
}
export async function priceWorkspace(w: Workspace) {
	const jobs = unbilled(w).map((j) => ({
		...j,
		service: j.service.startsWith("Customer order · ") ? j.notes : j.service,
	}));
	await priceOrders(jobs);
	const prices = new Map(jobs.map((j) => [j.id, j]));
	for (const e of w.entries)
		if (e.kind === "job") {
			e.estimate = prices.get(e.id)?.estimate;
			e.draftLines = prices.get(e.id)?.draftLines;
		}
	return w;
}
export function estimates(w: Workspace, person = "", from = "", to = "") {
	let amount = BigInt(0),
		missing = 0;
	for (const j of unbilled(w)) {
		if ((from && j.day < from) || (to && j.day > to)) continue;
		if (person && ![j.person, j.lead, j.assistant].includes(person)) continue;
		if (j.estimate === undefined) {
			missing++;
			continue;
		}
		const split = allocation(cents(j.estimate), j.share);
		amount +=
			!person || person === j.person
				? cents(j.estimate)
				: person === j.lead
					? split.direct
					: split.assisted;
	}
	return { amount, missing };
}
export function paymentText(total: bigint, received: bigint) {
	const status =
		received === total
			? "Paid"
			: received === BigInt(0)
				? "Unpaid"
				: "Partially paid";
	return (
		status +
		" · Received " +
		rupees(received) +
		" · Outstanding " +
		rupees(total - received)
	);
}
