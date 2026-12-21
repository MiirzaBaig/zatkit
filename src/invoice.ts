import type { X509Certificate } from "node:crypto";
import { BitString, fromBER, Sequence } from "asn1js";
import { attachment, renderInvoice } from "./builder.js";
import { publicKeyDer, signBytes } from "./device.js";
import { money } from "./fields.js";
import { hashInvoice } from "./hash.js";
import { type Order, validateOrder } from "./order.js";
import { encodeQr } from "./qr.js";
import { extension, marker } from "./xades.js";

export interface Credentials {
	privateKey: Uint8Array;
	certificate: X509Certificate;
}
export type InvoiceOrder = Order &
	(
		| { profile: "standard" }
		| { profile: "simplified"; credentials: Credentials }
	);
export function certificateSignature(cert: X509Certificate) {
	const { result } = fromBER(cert.raw);
	const bits = result instanceof Sequence && result.valueBlock.value[2];
	if (!(bits instanceof BitString))
		throw Error("invalid certificate signature");
	return Buffer.from(bits.valueBlock.valueHexView);
}
export function createInvoice(order: InvoiceOrder) {
	const totals = validateOrder(order);
	const unsigned = renderInvoice(order, totals);
	const hash = hashInvoice(unsigned);
	if (order.profile === "standard") return { xml: unsigned, hash, qr: null };
	const { privateKey, certificate: cert } = order.credentials;
	const publicKey = publicKeyDer(privateKey);
	const parsed = fromBER(cert.raw).result;
	const tbs = parsed instanceof Sequence && parsed.valueBlock.value[0];
	const spki = tbs instanceof Sequence && tbs.valueBlock.value[6];
	if (
		!(spki instanceof Sequence) ||
		!publicKey.equals(Buffer.from(spki.toBER(false)))
	)
		throw Error("expected matching secp256k1 key");
	const now = new Date();
	if (now < new Date(cert.validFrom) || now > new Date(cert.validTo))
		throw Error("certificate outside validity period");
	const signature = signBytes(Buffer.from(hash, "base64"), privateKey).toString(
		"base64",
	);
	const { payable, vat } = totals;
	const qr = encodeQr(
		{
			seller: order.seller.name,
			vat: order.seller.vat,
			issuedAt: order.issuedAt,
			total: money(payable),
			tax: money(vat),
		},
		{
			hash,
			signature,
			publicKey,
			certificateSignature: certificateSignature(cert),
		},
	);
	const stamp = extension(
		cert,
		now.toISOString().slice(0, 19),
		hash,
		signature,
	);
	const xml = unsigned
		.replace("<cbc:ProfileID>", (m) => stamp + m)
		.replace(
			"<cac:AccountingSupplierParty>",
			(m) => attachment("QR", qr) + marker + m,
		);
	return { xml, hash, qr };
}
