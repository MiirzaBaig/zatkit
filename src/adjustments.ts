import { field, units } from "./fields.js";
import type { Vat } from "./vat.js";

export type Adjustment = (
	| { kind: "allowance"; reasonCode?: never }
	| { kind: "charge"; reasonCode: string }
) & {
	amount: string;
	category: Vat["category"];
	reason: string;
};
export function adjustments(
	items: readonly Adjustment[],
	groups: Map<string, { tax: Vat; net: bigint }>,
) {
	if (!Array.isArray(items)) throw Error("invalid adjustments");
	let allowances = 0n,
		charges = 0n;
	const entries = items.map((item: Adjustment, i) => {
		const key = `adjustments[${i}]`;
		field(item?.kind, `${key}.kind`, /^(allowance|charge)$/);
		field(item.reason, `${key}.reason`);
		const group = groups.get(item.category);
		if (
			!group ||
			(groups.has("O") && item.category !== "O" && item.kind === "allowance")
		)
			throw Error(`invalid ${key}.category`);
		const value = units(item.amount, `${key}.amount`, 2);
		if (!value) throw Error(`invalid ${key}.amount`);
		const charge = item.kind === "charge";
		if (charge) {
			field(item.reasonCode, `${key}.reasonCode`, /^[A-Z]{1,3}$/);
			charges += value;
		} else allowances += value;
		group.net += charge ? value : -value;
		return {
			charge,
			code: charge ? item.reasonCode : undefined,
			value,
			reason: item.reason,
			tax: group.tax,
		};
	});
	return { entries, allowances, charges };
}
