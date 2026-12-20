export interface Stamp {
	hash: string;
	signature: string;
	publicKey: Uint8Array;
	certificateSignature: Uint8Array;
}
export function encodeQr(
	data: {
		seller: string;
		vat: string;
		issuedAt: string;
		total: string;
		tax: string;
	},
	stamp: Stamp,
) {
	const values = [
		data.seller,
		data.vat,
		data.issuedAt,
		data.total,
		data.tax,
		stamp.hash,
		stamp.signature,
		stamp.publicKey,
		stamp.certificateSignature,
	];
	const bytes = values.map((value, i) => {
		const buffer =
			typeof value === "string"
				? Buffer.from(value, "utf8")
				: Buffer.from(value);
		if (!buffer.length || buffer.length > 255)
			throw Error(`invalid QR length for tag ${i + 1}`);
		return Buffer.concat([Buffer.from([i + 1, buffer.length]), buffer]);
	});
	const qr = Buffer.concat(bytes).toString("base64");
	if (qr.length > 700) throw Error("QR exceeds 700 characters");
	return qr;
}
