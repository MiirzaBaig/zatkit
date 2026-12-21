import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoice, hashInvoice } from "../dist/index.js";
import { order } from "./example.js";

const baseline = {
	standardinvoice: "koJUYEhgEhmYp/aKpRH3zOPZ9U8OUxe/ugEliDD7uYM=",
	standardcredit: "a5M/ILw/R8KQmzP5wBwLFCxR+RXmsWV7H2OxdycxMvo=",
	standarddebit: "h3A4t7zXv+1KBZiKMQVyMO/mYWu7zytQiV8bs55+Nhk=",
	simplifiedinvoice: "0ij+1c1IcX2TFyiNLCwmnhaMQbjpeXY3d3kk3Kst0Gg=",
	simplifiedcredit: "CkwICrHjnT4ymsZuXxJilIebgE1MW5avhFJOiyK13P4=",
	simplifieddebit: "1xMRx58x6PRLNi3JvD0xICVz3mn9INBh/lPq/mGUjfw=",
};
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
			assert.equal(hashInvoice(xml), baseline[profile + kind]);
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
