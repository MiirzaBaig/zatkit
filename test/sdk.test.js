import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { DOMParser } from "@xmldom/xmldom";
import { fromBER } from "asn1js";
import { certificateSignature } from "../dist/certificate.js";
import { encodeQr, hashInvoice } from "../dist/index.js";
import { properties } from "../dist/xades.js";

function tags(qr) {
	const bytes = Buffer.from(qr, "base64");
	const values = [];
	for (let offset = 0; offset < bytes.length; ) {
		assert.equal(bytes[offset], values.length + 1);
		const end = offset + 2 + bytes[offset + 1];
		assert.ok(end <= bytes.length);
		values.push(bytes.subarray(offset + 2, end));
		offset = end;
	}
	return values;
}
function checkSample(xml) {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const text = (tag, root = doc) =>
		root.getElementsByTagName(tag)[0].textContent;
	const hash = hashInvoice(xml);
	assert.equal(hash, text("ds:DigestValue"));
	const cert = new X509Certificate(
		Buffer.from(text("ds:X509Certificate"), "base64"),
	);
	const prop = properties(cert, text("xades:SigningTime"));
	assert.equal(
		prop.digest,
		doc.getElementsByTagName("ds:DigestValue")[1].textContent,
	);
	const signature = text("ds:SignatureValue");
	const spki = fromBER(cert.raw).result.valueBlock.value[0].valueBlock.value[6];
	const publicKey = Buffer.from(spki.toBER(false));
	assert.ok(
		secp256k1.verify(
			Buffer.from(signature, "base64"),
			Buffer.from(hash, "base64"),
			spki.valueBlock.value[1].valueBlock.valueHexView,
			{ format: "der", prehash: true, lowS: false },
		),
	);
	const reference = Array.from(
		doc.getElementsByTagName("cac:AdditionalDocumentReference"),
	).find((r) => text("cbc:ID", r) === "QR");
	const qr = text("cbc:EmbeddedDocumentBinaryObject", reference);
	const data = {
		seller: text("cbc:RegistrationName"),
		vat: text("cbc:CompanyID"),
		issuedAt: `${text("cbc:IssueDate")}T${text("cbc:IssueTime")}`,
		total: text("cbc:PayableAmount"),
		tax: text("cbc:TaxAmount"),
	};
	const stamp = {
		hash,
		signature,
		publicKey,
		certificateSignature: certificateSignature(cert),
	};
	const simplified = doc
		.getElementsByTagName("cbc:InvoiceTypeCode")[0]
		.getAttribute("name")
		.startsWith("02");
	const expected = [...Object.values(data), hash, signature, publicKey];
	if (simplified) {
		expected.push(stamp.certificateSignature);
		assert.equal(encodeQr(data, stamp), qr);
	}
	assert.deepEqual(
		tags(qr),
		expected.map((value) => Buffer.from(value)),
	);
}
const samples = process.env.ZATCA_SAMPLES;
if (samples) {
	const files = readdirSync(samples, { recursive: true }).filter((f) =>
		f.endsWith(".xml"),
	);
	assert.ok(files.length);
	for (const file of files)
		test(file, () => checkSample(readFileSync(join(samples, file), "utf8")));
}
