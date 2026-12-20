import { createHash } from "node:crypto";

export interface Party {
	name: string;
	vat: string;
	street: string;
	building: string;
	district: string;
	city: string;
	postal: string;
}
export interface Chain {
	counter: number;
	previous: string;
}
export function nextChain(last?: { counter: number; hash: string }): Chain {
	if (
		last &&
		(!Number.isSafeInteger(last.counter) ||
			last.counter < 1 ||
			last.counter >= Number.MAX_SAFE_INTEGER ||
			!digest(last.hash))
	)
		throw Error("invalid preceding document");
	return last
		? { counter: last.counter + 1, previous: last.hash }
		: {
				counter: 1,
				previous: Buffer.from(
					createHash("sha256").update("0").digest("hex"),
				).toString("base64"),
			};
}
function digest(s: string) {
	return (
		/^[A-Za-z0-9+/]{43}=$/.test(s) &&
		Buffer.from(s, "base64").toString("base64") === s
	);
}
export interface Line {
	name: string;
	quantity: string;
	price: string;
	discount?: string;
}
export type Order = {
	id: string;
	uuid: string;
	issuedAt: string;
	deliveryDate: string;
	paymentCode: "10" | "30" | "42" | "48";
	seller: Party & { crn: string };
	chain: Chain;
	lines: readonly Line[];
} & (
	| { profile: "standard"; buyer: Party }
	| { profile: "simplified"; buyer?: Party }
) &
	(
		| { kind: "invoice" }
		| { kind: "credit" | "debit"; original: string; reason: string }
	);

export function field(s: string, key: string, pattern?: RegExp) {
	if (
		typeof s !== "string" ||
		!s.trim() ||
		/[^\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(s) ||
		(pattern && !pattern.test(s))
	)
		throw Error(`invalid ${key}`);
}
function party(p: Party, key: string) {
	for (const name of ["name", "city", "street", "district"] as const)
		field(p?.[name], `${key}.${name}`);
	field(p.vat, `${key}.vat`, /^3\d{13}3$/);
	field(p.building, `${key}.building`, /^\d{4}$/);
	field(p.postal, `${key}.postal`, /^\d{5}$/);
}
function units(value: string, key: string, digits = 6) {
	field(value, key, new RegExp(`^\\d{1,12}(?:\\.\\d{1,${digits}})?$`));
	const [whole, fraction = ""] = value.split(".");
	return BigInt(whole + fraction.padEnd(digits, "0"));
}
const tax = (net: bigint) => (net * 15n + 50n) / 100n;
export const money = (n: bigint) =>
	`${String(n / 100n)}.${String(n % 100n).padStart(2, "0")}`;
export function validateOrder(o: Order) {
	field(o.id, "id");
	field(o.uuid, "uuid", /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i);
	field(o.issuedAt, "issuedAt", /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
	const date = new Date(o.issuedAt);
	if (
		!Number.isFinite(date.valueOf()) ||
		date.toISOString().replace(".000", "") !== o.issuedAt
	)
		throw Error("invalid issuedAt");
	field(o.paymentCode, "paymentCode", /^(10|30|42|48)$/);
	field(o.deliveryDate, "deliveryDate", /^\d{4}-\d\d-\d\d$/);
	const delivery = new Date(o.deliveryDate);
	if (
		!Number.isFinite(delivery.valueOf()) ||
		delivery.toISOString().slice(0, 10) !== o.deliveryDate
	)
		throw Error("invalid deliveryDate");
	field(o.profile, "profile", /^(standard|simplified)$/);
	field(o.kind, "kind", /^(credit|debit|invoice)$/);
	if (o.kind !== "invoice") {
		field(o.original, "original");
		field(o.reason, "reason");
	}
	party(o.seller, "seller");
	field(o.seller.crn, "crn", /^\d{10}$/);
	if (o.profile === "standard") party(o.buyer, "buyer");
	else if (o.buyer) party(o.buyer, "buyer");
	const { counter, previous } = o.chain;
	if (
		!Number.isSafeInteger(counter) ||
		counter < 1 ||
		(counter === 1 ? previous !== nextChain().previous : !digest(previous))
	)
		throw Error("invalid chain");
	if (!Array.isArray(o.lines) || !o.lines.length) throw Error("missing lines");
	const lines = o.lines.map((line: Line, i) => {
		const key = `lines[${i}].`;
		field(line.name, `${key}name`);
		const q = units(line.quantity, `${key}quantity`);
		if (!q) throw Error(`invalid ${key}quantity`);
		const discount = units(line.discount ?? "0", `${key}discount`, 2);
		const net =
			(units(line.price, `${key}price`) * q + 5000000000n) / 10000000000n -
			discount;
		if (net < 0) throw Error(`excess ${key}discount`);
		return { line, net, vat: tax(net), discount };
	});
	const net = lines.reduce((n, l) => n + l.net, 0n);
	return { lines, net, vat: tax(net) };
}
