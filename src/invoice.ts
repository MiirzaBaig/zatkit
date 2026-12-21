import type { X509Certificate } from "node:crypto";
import { attachment, renderInvoice } from "./builder.js";
import {
	certificateSignature,
	checkSigningCertificate,
} from "./certificate.js";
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
export function createInvoice(order: InvoiceOrder) {
	const totals = validateOrder(order);
	const unsigned = renderInvoice(order, totals);
	const hash = hashInvoice(unsigned);
	if (order.profile === "standard") return { xml: unsigned, hash, qr: null };
	const { privateKey, certificate: cert } = order.credentials;
	const publicKey = publicKeyDer(privateKey);
	const now = new Date();
	checkSigningCertificate(cert, publicKey, order.seller.vat, now);
	const signature = signBytes(Buffer.from(hash, "base64"), privateKey).toString(
		"base64",
	);
	const { payable, vatSar } = totals;
	const qr = encodeQr(
		{
			seller: order.seller.name,
			vat: order.seller.vat,
			issuedAt: order.issuedAt,
			total: money(payable),
			tax: money(vatSar),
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
