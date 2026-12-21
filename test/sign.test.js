import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import test from "node:test";
import { createInvoice, hashInvoice } from "../dist/index.js";
import { order } from "./example.js";

const key = () => randomBytes(32);
function fixture(profile = "1100") {
	const privateKey = key();
	const der = Buffer.concat([
		Buffer.from("302e0201010420", "hex"),
		privateKey,
		Buffer.from("a00706052b8104000a", "hex"),
	]);
	const certificate = new X509Certificate(
		execFileSync(
			"bash",
			[
				"-c",
				`cat | openssl req -new -x509 -keyform DER -key /dev/stdin -subj /CN=test -days 1 -config <(printf '[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nsubjectAltName=dirName:device\n[device]\nUID=${order.seller.vat}\ntitle=${profile}\n')`,
			],
			{ input: der },
		),
	);
	return { privateKey, certificate };
}
test("sign in memory and verify invoice digest", () => {
	const { privateKey, certificate } = fixture();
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
test("check certificate identity, profile and validity", async () => {
	const credentials = fixture();
	assert.throws(
		() =>
			createInvoice({
				...order,
				credentials,
				seller: { ...order.seller, vat: "311111111111113" },
			}),
		/seller vat/,
	);
	assert.throws(
		() => createInvoice({ ...order, credentials: fixture("1000") }),
		/disallows/,
	);
	const { checkSigningCertificate } = await import("../dist/certificate.js");
	const { publicKeyDer } = await import("../dist/device.js");
	for (const date of [new Date(0), new Date("2100-01-01")])
		assert.throws(
			() =>
				checkSigningCertificate(
					credentials.certificate,
					publicKeyDer(credentials.privateKey),
					order.seller.vat,
					date,
				),
			/validity/,
		);
});
