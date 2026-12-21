import { randomUUID } from "node:crypto";
import { createInvoice, nextChain, validateOrder } from "zatkit";

const issuedAt = `${new Date().toISOString().slice(0, 19)}Z`;
const seller = {
	name: "test shop",
	vat: "399999999900003",
	crn: "1010123456",
	street: "king road",
	building: "1234",
	district: "north",
	city: "riyadh",
	postal: "12345",
};
let chain = nextChain();
function prepare(sale) {
	const order = {
		profile: "standard",
		kind: "invoice",
		uuid: randomUUID(),
		chain,
		issuedAt,
		deliveryDate: issuedAt.slice(0, 10),
		paymentCode: "10",
		seller,
		buyer: { ...seller, name: "test buyer", vat: "311111111111113" },
		...sale,
	};
	const { hash } = createInvoice(order);
	const { payable, vatSar, currency } = validateOrder(order);
	console.log(
		order.id,
		currency,
		"payable (minor units)",
		payable,
		"vat (halalas)",
		vatSar,
	);
	chain = nextChain({ counter: chain.counter, hash });
	return { id: order.id, uuid: order.uuid, issuedAt };
}
prepare({
	id: "mixed",
	lines: [
		{ name: "supplies", quantity: "1", price: "100" },
		{
			name: "medicine",
			quantity: "1",
			price: "40",
			vat: { category: "Z", reasonCode: "VATEX-SA-35" },
		},
	],
	adjustments: [
		{ kind: "allowance", category: "S", reason: "discount", amount: "0.07" },
		{ kind: "allowance", category: "Z", reason: "discount", amount: "0.03" },
		{
			kind: "charge",
			category: "S",
			reason: "Legalisation fee",
			reasonCode: "LF",
			amount: "1.00",
		},
	],
	rounding: "-0.04",
});
const fx = { currency: "USD", sarPerUnit: "3.75" };
const advances = ["600", "400"].map((net) => {
	const reference = prepare({
		...fx,
		id: `advance-${net}`,
		kind: "advance",
		lines: [{ name: "advance", quantity: "1", price: net }],
	});
	return { ...reference, net };
});
prepare({
	...fx,
	id: "balance",
	lines: [{ name: "goods", quantity: "1", price: "2000" }],
	adjustments: [
		{ kind: "allowance", category: "S", amount: "100", reason: "discount" },
	],
	advances,
});
