import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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
const samples = process.env.ZATCA_SAMPLES;
if (samples) {
	const files = readdirSync(samples, { recursive: true }).filter((f) =>
		f.endsWith(".xml"),
	);
	assert.ok(files.length);
	for (const f of files)
		test(f, () => {
			const xml = readFileSync(join(samples, f), "utf8");
			assert.equal(hashInvoice(xml), xml.match(/<ds:DigestValue>(.*?)</)?.[1]);
		});
}
