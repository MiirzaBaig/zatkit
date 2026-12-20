import assert from "node:assert/strict";
import test from "node:test";
import { encodeQr } from "../dist/index.js";
import { order } from "./example.js";

const data = {
	seller: "ش".repeat(64),
	vat: order.seller.vat,
	issuedAt: order.issuedAt,
	total: "1.15",
	tax: "0.15",
};
const stamp = {
	hash: "a".repeat(44),
	signature: "b".repeat(96),
	publicKey: Buffer.alloc(88, 255),
	certificateSignature: Buffer.alloc(71, 128),
};
test("unsigned byte lengths and binary key data", () => {
	let bytes = Buffer.from(encodeQr(data, stamp), "base64");
	assert.equal(bytes[1], 128);
	for (const [i, value] of [
		...Object.values(data),
		...Object.values(stamp),
	].entries()) {
		assert.equal(bytes[0], i + 1);
		const end = bytes[1] + 2;
		assert.deepEqual(bytes.subarray(2, end), Buffer.from(value));
		bytes = bytes.subarray(end);
	}
	assert.equal(bytes.length, 0);
	assert.throws(
		() => encodeQr({ ...data, seller: "ش".repeat(128) }, stamp),
		/tag 1/,
	);
	assert.throws(
		() => encodeQr({ ...data, seller: "x".repeat(255) }, stamp),
		/700/,
	);
});
