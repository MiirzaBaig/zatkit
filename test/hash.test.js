import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoice, hashInvoice, nextChain } from "../dist/index.js";
import { order } from "./example.js";

test("canonical hash matches libxml and preserves significant space", () => {
	const xml = buildInvoice(order);
	const hash = hashInvoice(xml);
	assert.equal(hash, "0ij+1c1IcX2TFyiNLCwmnhaMQbjpeXY3d3kk3Kst0Gg=");
	assert.equal(nextChain({ counter: 1, hash }).previous, hash);
	assert.equal(
		hashInvoice(
			xml.replace(
				"</Invoice>",
				"<cac:Signature/><ext:UBLExtensions/><cac:AdditionalDocumentReference><cbc:ID>QR</cbc:ID></cac:AdditionalDocumentReference></Invoice>",
			),
		),
		hash,
	);
	assert.notEqual(hashInvoice(xml.replace("</Invoice>", " </Invoice>")), hash);
	assert.throws(() => hashInvoice(`<!DOCTYPE Invoice>${xml}`));
});
test("bound xml size and depth", () => {
	assert.throws(
		() => hashInvoice("x".repeat(10 * 1024 * 1024 + 1)),
		/too large/,
	);
	assert.throws(
		() =>
			hashInvoice(
				buildInvoice(order).replace(
					"</Invoice>",
					`${"<a>".repeat(110) + "</a>".repeat(110)}</Invoice>`,
				),
			),
		/too deep/,
	);
});
