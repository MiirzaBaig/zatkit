import { field, timestamp, units, uuid } from "./fields.js";
import type { Order } from "./order.js";

export interface Advance {
	id: string;
	uuid: string;
	issuedAt: string;
	net: string;
}
export function appliedAdvances(order: Order) {
	if (order.advances === undefined) return [];
	if (order.kind !== "invoice" || !Array.isArray(order.advances))
		throw Error("invalid advances");
	const ids = new Set([order.id]);
	const seen = new Set([order.uuid.toLowerCase()]);
	return order.advances.map((item: Advance, i) => {
		const key = `advances[${i}]`;
		field(item?.id, `${key}.id`);
		uuid(item.uuid, `${key}.uuid`);
		timestamp(item.issuedAt, `${key}.issuedAt`);
		if (
			item.issuedAt > order.issuedAt ||
			seen.has(item.uuid.toLowerCase()) ||
			ids.has(item.id)
		)
			throw Error(`invalid ${key} reference`);
		ids.add(item.id);
		seen.add(item.uuid.toLowerCase());
		const net = units(item.net, `${key}.net`, 2);
		if (!net) throw Error(`invalid ${key}.net`);
		return { item, net, vat: (net * 15n + 50n) / 100n };
	});
}
