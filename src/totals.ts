import { field, units } from "./fields.js";
import type { Line } from "./order.js";
import { type Vat, validateVat } from "./vat.js";

type Group = { tax: Vat; net: bigint; vat: bigint };
const taxDue = (net: bigint, tax: Vat) =>
	tax.category === "S" ? (net * 15n + 50n) / 100n : 0n;
export function calculate(items: readonly Line[]) {
	const byCategory = new Map<string, Group>();
	const lines = items.map((line, i) => {
		const key = `lines[${i}].`;
		field(line?.name, `${key}name`);
		const tax = validateVat(line.vat, `${key}vat`);
		const q = units(line.quantity, `${key}quantity`);
		if (!q) throw Error(`invalid ${key}quantity`);
		const discount = units(line.discount ?? "0", `${key}discount`, 2);
		const net =
			(units(line.price, `${key}price`) * q + 5000000000n) / 10000000000n -
			discount;
		if (net < 0) throw Error(`excess ${key}discount`);
		const group = byCategory.get(tax.category) ?? { tax, net: 0n, vat: 0n };
		if (
			group.tax.reasonCode !== tax.reasonCode ||
			group.tax.reason !== tax.reason
		)
			throw Error(`conflicting ${key}vat reasons`);
		group.net += net;
		byCategory.set(tax.category, group);
		return { line, tax, net, vat: taxDue(net, tax), discount };
	});
	const groups = Array.from(byCategory.values());
	let net = 0n,
		vat = 0n;
	for (const group of groups) {
		group.vat = taxDue(group.net, group.tax);
		net += group.net;
		vat += group.vat;
	}
	return { lines, groups, net, vat, payable: net + vat };
}
export type Totals = ReturnType<typeof calculate>;
