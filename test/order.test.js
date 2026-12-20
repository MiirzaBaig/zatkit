import assert from "node:assert/strict";
import test from "node:test";
import { nextChain, validateOrder } from "../dist/index.js";
import { order } from "./example.js";

test("round half up and discount before tax", () => {
	const { net, vat } = validateOrder(order);
	assert.equal(net, 100n);
	assert.equal(vat, 15n);
	const line = { name: "x", price: "0.03", quantity: "1" };
	assert.equal(validateOrder({ ...order, lines: [line, line] }).vat, 1n);
});
test("reject invalid orders", () => {
	for (const change of [
		{ profile: "standard" },
		{ kind: "debit" },
		{ lines: [] },
		{ issuedAt: "2026-02-30T00:00:00Z" },
		{ id: "\0" },
		{ chain: { counter: 2, previous: "x" } },
	])
		assert.throws(() => validateOrder({ ...order, ...change }));
	assert.throws(() => nextChain({ counter: 1, hash: "x" }));
});
test("payment and delivery are explicit", () => {
	assert.throws(
		() => validateOrder({ ...order, deliveryDate: "2026-02-30" }),
		/deliveryDate/,
	);
	assert.throws(
		() => validateOrder({ ...order, paymentCode: undefined }),
		/paymentCode/,
	);
});
