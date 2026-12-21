import { adjustments } from "./adjustments.js";
import { appliedAdvances } from "./advances.js";
import { field, units } from "./fields.js";
import type { Order } from "./order.js";
import { type Vat, validateVat } from "./vat.js";

type Group = { tax: Vat; net: bigint; vat: bigint };
const taxDue = (net: bigint, tax: Vat) =>
	tax.category === "S" ? (net * 15n + 50n) / 100n : 0n;
export function calculate(order: Order) {
	const byCategory = new Map<string, Group>();
	const lines = order.lines.map((line, i) => {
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
	const { entries, allowances, charges } = adjustments(
		order.adjustments === undefined ? [] : order.adjustments,
		byCategory,
	);
	const groups = Array.from(byCategory.values());
	let net = 0n,
		vat = 0n;
	for (const group of groups) {
		if (group.net < 0n) throw Error("allowances exceed category total");
		group.vat = taxDue(group.net, group.tax);
		net += group.net;
		vat += group.vat;
	}
	const raw = order.rounding === undefined ? "0" : order.rounding;
	field(raw, "rounding");
	const rounding = raw.startsWith("-")
		? -units(raw.slice(1), "rounding", 2)
		: units(raw, "rounding", 2);
	const advances = appliedAdvances(order);
	const prepaid = advances.reduce((sum, p) => sum + p.net + p.vat, 0n);
	if (advances.length && (groups.length !== 1 || !byCategory.has("S")))
		throw Error("advances require standard-rated lines");
	const currency = order.currency === undefined ? "SAR" : order.currency;
	field(currency, "currency", /^(SAR|USD|EUR|GBP|AED)$/);
	if (currency === "SAR" && order.sarPerUnit !== undefined)
		throw Error("unexpected sarPerUnit");
	const rate =
		currency === "SAR" ? 1000000n : units(order.sarPerUnit ?? "", "sarPerUnit");
	if (!rate) throw Error("invalid sarPerUnit");
	const vatSar = (vat * rate + 500000n) / 1000000n;
	const payable = net + vat + rounding - prepaid;
	if (payable < 0n) throw Error("negative payable amount");
	return {
		lines,
		currency,
		vatSar,
		groups,
		net,
		vat,
		payable,
		advances,
		prepaid,
		entries,
		allowances,
		charges,
		rounding,
	};
}
export type Totals = ReturnType<typeof calculate>;
