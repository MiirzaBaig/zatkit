import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoice, validateOrder } from "../dist/index.js";
import { mixed, order, other } from "./example.js";

test("split a mixed sale by tax category", () => {
	const sale = { ...order, lines: mixed };
	const { net, vat } = validateOrder(sale);
	assert.equal(net, 14000n);
	assert.equal(vat, 1500n);
	const xml = buildInvoice(sale);
	assert.match(xml, /PayableAmount currencyID="SAR">155.00</);
	assert.equal(xml.match(/<cac:TaxSubtotal>/g).length, 2);
	assert.match(xml, /TaxExemptionReasonCode>VATEX-SA-35</);
});
test("reject invalid tax fields before serialization", () => {
	for (const vat of [
		null,
		{ category: "Z" },
		{ category: "E", reasonCode: "VATEX-SA-35" },
		{ category: "O", reasonCode: "VATEX-SA-OOS" },
		{ category: "S", rate: 5 },
		{ category: "X" },
	])
		assert.throws(
			() =>
				validateOrder({ ...order, lines: [mixed[0], { ...mixed[1], vat }] }),
			/lines\[1\].vat/,
		);
});
test("combine discounted lines and round category tax once", () => {
	const item = {
		name: "small",
		price: "0.035",
		quantity: "1",
		discount: "0.01",
	};
	const result = validateOrder({
		...order,
		lines: [item, item, ...mixed.slice(1), ...other],
	});
	assert.equal(result.net, 7506n);
	assert.equal(result.vat, 1n);
	assert.equal(result.groups.length, 4);
});
test("a category needs one consistent reason", () => {
	const second = {
		...mixed[1],
		vat: { category: "Z", reasonCode: "VATEX-SA-36" },
	};
	assert.throws(
		() => validateOrder({ ...order, lines: [...mixed, second] }),
		/lines\[2\].vat/,
	);
});
test("exempt and out of scope stay separate with escaped reasons", () => {
	const lines = [
		other[0],
		{ ...other[1], vat: { ...other[1].vat, reason: "a & b" } },
	];
	const xml = buildInvoice({ ...order, lines });
	assert.match(xml, /VATEX-SA-29-7/);
	assert.match(xml, /VATEX-SA-OOS/);
	assert.match(xml, /TaxExemptionReason>a &amp; b</);
	assert.match(xml, /PayableAmount currencyID="SAR">35.00</);
});
