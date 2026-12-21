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
