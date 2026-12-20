import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createInvoice, hashInvoice } from "../dist/index.js";
import { properties } from "../dist/xades.js";
import { order } from "./example.js";

const key = () => randomBytes(32);
test("sign in memory and verify invoice digest", () => {
	const privateKey = key();
	const der = Buffer.concat([
		Buffer.from("302e0201010420", "hex"),
		privateKey,
		Buffer.from("a00706052b8104000a", "hex"),
	]);
	const certificate = new X509Certificate(
		execFileSync(
			"sh",
			[
				"-c",
				"cat | openssl req -new -x509 -keyform DER -key /dev/stdin -subj /CN=test -days 1",
			],
			{ input: der },
		),
	);
	const { xml, hash, qr } = createInvoice({
		...order,
		credentials: { privateKey, certificate },
	});
	assert.equal(hashInvoice(xml), hash);
	assert.ok(xml.includes(qr));
	const signature = Buffer.from(
		xml.match(/<ds:SignatureValue>(.*?)</)[1],
		"base64",
	);
	const verified = execFileSync(
		"bash",
		[
			"-c",
			'openssl dgst -sha256 -verify <(echo "$CERT" | openssl x509 -pubkey -noout) -signature <(echo "$SIG" | openssl base64 -d)',
		],
		{
			env: {
				PATH: process.env.PATH,
				CERT: certificate.toString(),
				SIG: signature.toString("base64"),
			},
			input: Buffer.from(hash, "base64"),
		},
	);
	assert.match(verified.toString(), /Verified OK/);
	assert.throws(
		() =>
			createInvoice({
				...order,
				credentials: { certificate, privateKey: key() },
			}),
		/matching/,
	);
});
test("standard awaits clearance", () => {
	assert.equal(
		createInvoice({ ...order, profile: "standard", buyer: order.seller }).qr,
		null,
	);
});
if (process.env.ZATCA_SAMPLES)
	test("sdk signed properties", () => {
		const xml = readFileSync(
			join(
				process.env.ZATCA_SAMPLES,
				"Simplified/Invoice/Simplified_Invoice.xml",
			),
			"utf8",
		);
		const cert = new X509Certificate(
			Buffer.from(xml.match(/<ds:X509Certificate>(.*?)</)[1], "base64"),
		);
		const props = properties(cert, xml.match(/<xades:SigningTime>(.*?)</)[1]);
		assert.ok(xml.includes(props.digest));
	});
