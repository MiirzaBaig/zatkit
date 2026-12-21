import {
	type BaseBlock,
	BitString,
	Constructed,
	Set as DerSet,
	fromBER,
	Integer,
	ObjectIdentifier,
	OctetString,
	PrintableString,
	Sequence,
	Utf8String,
} from "asn1js";
import { publicKeyDer, signBytes } from "./device.js";
import { field } from "./fields.js";
export type Environment = "sandbox" | "simulation" | "production";
export interface Device {
	commonName: string;
	organization: string;
	branch: string;
	serial: string;
	vat: string;
	profile: "1000" | "0100" | "1100";
	location: string;
	industry: string;
}
const seq = (...value: BaseBlock[]) => new Sequence({ value });
const oid = (value: string) => new ObjectIdentifier({ value });
const set = (item: BaseBlock) => new DerSet({ value: [item] });
const explicit = (tagNumber: number, item: BaseBlock) =>
	new Constructed({ idBlock: { tagClass: 3, tagNumber }, value: [item] });
function attribute(id: string, value: string) {
	field(value, id);
	return set(seq(oid(id), new Utf8String({ value })));
}
const extension = (id: string, item: BaseBlock) =>
	seq(oid(id), new OctetString({ valueHex: item.toBER(false) }));
export function createCsr(d: Device, key: Uint8Array, env: Environment) {
	field(d.serial, "serial", /^1-[^|]+\|2-[^|]+\|3-[^|]+$/);
	field(d.vat, "vat", /^3\d{13}3$/);
	field(d.profile, "profile", /^(10|01|11)00$/);
	const subject = seq(
		set(seq(oid("2.5.4.6"), new PrintableString({ value: "SA" }))),
		attribute("2.5.4.10", d.organization),
		attribute("2.5.4.11", d.branch),
		attribute("2.5.4.3", d.commonName),
	);
	const directory = seq(
		attribute("2.5.4.4", d.serial),
		attribute("0.9.2342.19200300.100.1.1", d.vat),
		attribute("2.5.4.12", d.profile),
		attribute("2.5.4.26", d.location),
		attribute("2.5.4.15", d.industry),
	);
	const prefix = { sandbox: "TST", simulation: "PRE", production: "" }[env];
	const template = new PrintableString({
		value: `${prefix}ZATCA-Code-Signing`,
	});
	const extensions = seq(
		extension("1.3.6.1.4.1.311.20.2", template),
		extension("2.5.29.17", seq(explicit(4, directory))),
	);
	const request = explicit(
		0,
		seq(oid("1.2.840.113549.1.9.14"), set(extensions)),
	);
	const info = seq(
		new Integer({ value: 0 }),
		subject,
		fromBER(publicKeyDer(key)).result,
		request,
	);
	const signature = signBytes(new Uint8Array(info.toBER(false)), key);
	const csr = seq(
		info,
		seq(oid("1.2.840.10045.4.3.2")),
		new BitString({ valueHex: signature }),
	);
	const body = Buffer.from(csr.toBER(false))
		.toString("base64")
		.match(/.{1,64}/g)
		?.join("\n");
	return `-----BEGIN CERTIFICATE REQUEST-----\n${body}\n-----END CERTIFICATE REQUEST-----\n`;
}
