import { rupees } from "../../../packages/validation/operations";
export function BillingChart({
	months,
	amounts,
}: {
	months: string[];
	amounts: bigint[];
}) {
	let peak = BigInt(0);
	for (const amount of amounts) {
		if (amount > peak) peak = amount;
	}
	if (!months.length) return null;
	if (!peak && amounts.every((v) => v === BigInt(0)))
		return <p className="emptyState">No billing recorded for this period.</p>;
	return (
		<div className="billingChart">
			{months.map((month, i) => (
				<div key={month}>
					<span>{month}</span>
					<span aria-hidden="true">
						<i
							style={{
								width:
									peak > BigInt(0)
										? Number((amounts[i] * BigInt(10000)) / peak) / 100 + "%"
										: "0%",
							}}
						/>
					</span>
					<span>{rupees(amounts[i])}</span>
				</div>
			))}
		</div>
	);
}
