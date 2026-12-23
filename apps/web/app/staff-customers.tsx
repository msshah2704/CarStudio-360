import {Loading} from "./loading";
import { useEffect, useState } from "react";
import { priceOrders, paymentText } from "./order-values";
import { api } from "./studio-api";
import { money } from "./configurator";
import { cents } from "../../../packages/validation/operations";

type Visit = {
	customer: string;
	name: string;
	id: string;
	day: string;
	service: string;
	vehicle: string;
	responsibility: string;
	completed: boolean;
	billDate: string | null;
	number: string | null;
	total: string | null;
	received: string;
	estimate?: string;
	items: string | null;
};
const date = (day: string) =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	});

export function StaffCustomers() {
	const [rows, set] = useState<Visit[]>(),
		[failed, fail] = useState(false),
		[query, search] = useState("");
	useEffect(() => {
		if (failed) return;
		let active = true;
		api("staff/customers")
			.then(async (data: Visit[]) => {
				await priceOrders(data.filter((v) => v.total === null));
				if (active) set(data);
			})
			.catch(() => {
				if (active) fail(true);
			});
		return () => {
			active = false;
		};
	}, [failed]);
	if (failed)
		return (
			<div role="alert">
				Could not load your visits.{" "}
				<button
					className="quiet"
					type="button"
					onClick={() => {
						fail(false);
					}}
				>
					Retry
				</button>
			</div>
		);
	if (!rows) return <Loading>Loading your customers…</Loading>;
	const groups = new Map<string, Visit[]>();
	for (const v of rows) {
		if (
			![v.name, v.day, v.service, v.vehicle, v.number, v.items, v.billDate]
				.join(" ")
				.toLowerCase()
				.includes(query.trim().toLowerCase())
		)
			continue;
		const list = groups.get(v.customer) ?? [];
		list.push(v);
		groups.set(v.customer, list);
	}
	return (
		<section className="ops panel visits">
			<h2>My customers</h2>
			<p>
				Jobs you led or assisted with. Estimates use current catalogue prices.
			</p>
			<div className="filters">
				<input
					type="search"
					aria-label="Search my customers"
					placeholder="Search name, vehicle, work or bill number"
					value={query}
					onChange={(e) => search(e.target.value)}
				/>
			</div>
			{!groups.size && (
				<p>
					{rows.length
						? "No matching visits."
						: "No jobs have been assigned to you yet."}
				</p>
			)}
			{[...groups].map(([id, visits]) => (
				<details key={id}>
					<summary>
						<strong>{visits[0].name}</strong>
						<span>
							{visits.length} {visits.length === 1 ? "job" : "jobs"} ·{" "}
							{date(visits[0].day)}
						</span>
						<b>
							{money(
								visits.reduce(
									(sum, v) =>
										sum +
										(v.total === null
											? cents(v.estimate ?? "0")
											: cents(v.total)),
									BigInt(0),
								),
							)}{" "}
							total{" "}
							{visits.some(
								(v) => v.total === null && v.estimate !== undefined,
							) && <span>Includes estimates</span>}
							{visits.some(
								(v) => v.total === null && v.estimate === undefined,
							) && " · Unpriced visits excluded"}
						</b>
					</summary>
					{visits.map((v) => (
						<article key={v.id}>
							<div>
								<strong>{v.vehicle}</strong>
								<p>{v.service}</p>
								<strong className="jobMeta">{date(v.day)}</strong>
								<p>
									{v.responsibility} ·{" "}
									{v.completed ? "Completed" : "In progress"}
								</p>
							</div>
							{v.billDate && v.total ? (
								<div>
									<strong>
										Bill {v.number} · {money(cents(v.total))}
									</strong>
									<p>
										{date(v.billDate)} · {v.items}
									</p>
									<p>{paymentText(cents(v.total), cents(v.received ?? "0"))}</p>
								</div>
							) : (
								<span>
									Not billed yet
									<strong>
										{v.estimate === undefined
											? "Price unavailable"
											: money(cents(v.estimate)) + " estimated"}
									</strong>
								</span>
							)}
						</article>
					))}
				</details>
			))}
		</section>
	);
}
