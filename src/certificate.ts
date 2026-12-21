import type { X509Certificate } from "node:crypto";
import {
	type BaseBlock,
	BitString,
	Constructed,
	Set as DerSet,
	fromBER,
	ObjectIdentifier,
	OctetString,
	PrintableString,
	Sequence,
	Utf8String,
} from "asn1js";

function children(block: BaseBlock | undefined): BaseBlock[] {
	if (
		block instanceof Constructed ||
		block instanceof Sequence ||
		block instanceof DerSet
	)
		return block.valueBlock.value;
	throw Error("invalid certificate structure");
}
function oid(block: BaseBlock | undefined) {
	if (!(block instanceof ObjectIdentifier))
		throw Error("invalid certificate identifier");
	return block.valueBlock.toString();
}

function identity(tbs: BaseBlock[]) {
	const extensions = tbs.find(
		(b) => b.idBlock.tagClass === 3 && b.idBlock.tagNumber === 3,
	);
	const san = children(children(extensions)[0]).find(
		(ext) => oid(children(ext)[0]) === "2.5.29.17",
	);
	const bytes = children(san).at(-1);
	if (!(bytes instanceof OctetString))
		throw Error("invalid subject alternative name");
	const names = children(fromBER(bytes.valueBlock.valueHexView).result);
	const directories = names.filter(
		(n) => n.idBlock.tagClass === 3 && n.idBlock.tagNumber === 4,
	);
	if (directories.length !== 1) throw Error("expected one device identity");
	const fields = new Map<string, string>();
	for (const set of children(children(directories[0])[0])) {
		for (const attr of children(set)) {
			const [key, value] = children(attr);
			const name = oid(key);
			if (name !== "0.9.2342.19200300.100.1.1" && name !== "2.5.4.12") continue;
			if (
				fields.has(name) ||
				!(value instanceof Utf8String || value instanceof PrintableString)
			)
				throw Error("invalid device identity");
			fields.set(name, value.valueBlock.value);
		}
	}
	return {
		vat: fields.get("0.9.2342.19200300.100.1.1"),
		profile: fields.get("2.5.4.12"),
	};
}

export function certificateSignature(cert: X509Certificate) {
	const bits = children(fromBER(cert.raw).result)[2];
	if (!(bits instanceof BitString))
		throw Error("invalid certificate signature");
	return Buffer.from(bits.valueBlock.valueHexView);
}
export function checkSigningCertificate(
	cert: X509Certificate,
	key: Buffer,
	vat: string,
	now: Date,
) {
	if (
		!(
			Date.parse(cert.validFrom) <= now.valueOf() &&
			now.valueOf() <= Date.parse(cert.validTo)
		)
	)
		throw Error("certificate outside validity period");
	const tbs = children(children(fromBER(cert.raw).result)[0]);
	const spki = tbs[6];
	if (
		!(spki instanceof Sequence) ||
		!key.equals(Buffer.from(spki.toBER(false)))
	)
		throw Error("expected matching secp256k1 key");
	const subject = identity(tbs);
	if (subject.vat !== vat) throw Error("certificate seller vat mismatch");
	if (subject.profile !== "0100" && subject.profile !== "1100")
		throw Error("certificate disallows simplified invoices");
}
