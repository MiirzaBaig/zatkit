import { createHash } from "node:crypto";
import type { Adjustment } from "./adjustments.js";
import type { Advance } from "./advances.js";
import { field, timestamp, uuid } from "./fields.js";
import { calculate } from "./totals.js";
import type { Vat } from "./vat.js";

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
	vat?: Vat;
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
	adjustments?: readonly Adjustment[];
	rounding?: string;
} & (
	| { currency?: "SAR"; sarPerUnit?: never }
	| { currency: "USD" | "EUR" | "GBP" | "AED"; sarPerUnit: string }
) &
	(
		| { profile: "standard"; buyer: Party }
		| { profile: "simplified"; buyer?: Party }
	) &
	(
		| { kind: "invoice"; advances?: readonly Advance[] }
		| { kind: "advance"; advances?: never }
		| {
				kind: "credit" | "debit";
				advances?: never;
				original: string;
				reason: string;
		  }
	);

function party(p: Party, key: string) {
	for (const name of ["name", "city", "street", "district"] as const)
		field(p?.[name], `${key}.${name}`);
	field(p.vat, `${key}.vat`, /^3\d{13}3$/);
	field(p.building, `${key}.building`, /^\d{4}$/);
	field(p.postal, `${key}.postal`, /^\d{5}$/);
}
export function validateOrder(o: Order) {
	field(o.id, "id");
	uuid(o.uuid, "uuid");
	timestamp(o.issuedAt, "issuedAt");
	field(o.paymentCode, "paymentCode", /^(10|30|42|48)$/);
	field(o.deliveryDate, "deliveryDate", /^\d{4}-\d\d-\d\d$/);
	const delivery = new Date(o.deliveryDate);
	if (
		!Number.isFinite(delivery.valueOf()) ||
		delivery.toISOString().slice(0, 10) !== o.deliveryDate
	)
		throw Error("invalid deliveryDate");
	field(o.profile, "profile", /^(standard|simplified)$/);
	field(o.kind, "kind", /^(credit|debit|invoice|advance)$/);
	if (o.kind === "credit" || o.kind === "debit") {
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
	return calculate(o);
}
