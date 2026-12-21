import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoice, validateOrder } from "../dist/index.js";
import { adjusted, order } from "./example.js";

test("allocate document adjustments exactly once", () => {
	const sale = { ...order, ...adjusted };
	const { net, vat, payable } = validateOrder(sale);
	assert.deepEqual([net, vat, payable], [14090n, 1514n, 15600n]);
	const xml = buildInvoice(sale);
	for (const [tag, value] of Object.entries({
		LineExtensionAmount: "140.00",
		TaxExclusiveAmount: "140.90",
		AllowanceTotalAmount: "0.10",
		ChargeTotalAmount: "1.00",
		PayableRoundingAmount: "-0.04",
		PayableAmount: "156.00",
	}))
		assert.ok(
			xml.includes(`<cbc:${tag} currencyID="SAR">${value}</cbc:${tag}>`),
		);
});
test("reject negative balances and invalid allocations", () => {
	for (const change of [
		{ category: "Z" },
		{ amount: "2" },
		{ amount: "0" },
		{ amount: "0.001" },
	])
		assert.throws(() =>
			validateOrder({
				...order,
				adjustments: [{ ...adjusted.adjustments[0], ...change }],
			}),
		);
	assert.throws(() => validateOrder({ ...order, rounding: "-2" }));
});
test("require a reason code on document charges", () =>
	assert.throws(
		() =>
			validateOrder({
				...order,
				adjustments: [
					{ kind: "charge", amount: "1", category: "S", reason: "fee" },
				],
			}),
		/reasonCode/,
	));

import { prepaid } from "./example.js";

test("apply two advances to the final balance", () => {
	const sale = { ...order, ...prepaid };
	const xml = buildInvoice(sale);
	assert.match(xml, /PrepaidAmount currencyID="SAR">1150.00</);
	assert.match(xml, /PayableAmount currencyID="SAR">1035.00</);
	assert.equal(xml.match(/<cbc:DocumentTypeCode>386/g).length, 2);
	assert.match(
		buildInvoice({ ...order, kind: "advance" }),
		/name="0200000">386</,
	);
	const [a] = sale.advances;
	for (const advances of [
		[a, a],
		[{ ...a, net: "2001" }],
		[{ ...a, issuedAt: "2030-01-01T00:00:00Z" }],
	])
		assert.throws(() => validateOrder({ ...sale, advances }));
});
test("convert vat to sar without changing the document balance", () => {
	const sale = { ...order, ...prepaid, currency: "USD", sarPerUnit: "3.75" };
	const xml = buildInvoice(sale);
	assert.match(xml, /TaxAmount currencyID="SAR">1068.75</);
	assert.match(xml, /TaxAmount currencyID="USD">285.00</);
	assert.match(xml, /PayableAmount currencyID="USD">1035.00</);
	assert.equal(xml.match(/currencyID="SAR"/g).length, 1);
	for (const rate of ["0", "-1", undefined, "1.1234567"])
		assert.throws(() => validateOrder({ ...sale, sarPerUnit: rate }));
});
