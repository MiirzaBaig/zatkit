import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { createCsr } from "../dist/index.js";

test("openssl accepts device request", () => {
	const csr = createCsr(
		{
			commonName: "register",
			organization: "seller",
			branch: "main",
			serial: "1-test|2-v1|3-42",
			vat: "399999999999993",
			profile: "1100",
			location: "Riyadh",
			industry: "Retail",
		},
		randomBytes(32),
		"sandbox",
	);
	const text = execFileSync("openssl", ["req", "-verify", "-text", "-noout"], {
		input: csr,
	}).toString();
	for (const value of [
		"TSTZATCA-Code-Signing",
		"secp256k1",
		"399999999999993",
		"1100",
		"1-test|2-v1|3-42",
	])
		assert.ok(text.includes(value));
});
