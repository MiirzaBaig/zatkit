import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoice } from "../dist/index.js";
import { order } from "./example.js";

for (const profile of ["standard", "simplified"])
	for (const [kind, code] of Object.entries({
		invoice: 388,
		credit: 381,
		debit: 383,
	})) {
		test(`${profile} ${kind}`, () => {
			const xml = buildInvoice({
				...order,
				profile,
				kind,
				original: "42",
				reason: "return",
				buyer: profile === "standard" ? order.seller : undefined,
			});
			assert.ok(
				xml.includes(
					`name="${profile === "standard" ? "01" : "02"}00000">${code}<`,
				),
			);
			assert.equal(xml.includes("BillingReference"), kind !== "invoice");
			assert.match(xml, /شركة &amp; Co/);
			assert.match(xml, /a &lt; b/);
			assert.match(xml, /PayableAmount currencyID="SAR">1.15</);
		});
	}
