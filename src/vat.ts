import { field } from "./fields.js";

const exempt = {
	"VATEX-SA-29":
		"Financial services mentioned in Article 29 of the VAT Regulations",
	"VATEX-SA-29-7":
		"Life insurance services mentioned in Article 29 of the VAT Regulations",
	"VATEX-SA-30":
		"Real estate transactions mentioned in Article 30 of the VAT Regulations",
};
const zero = {
	"VATEX-SA-35": "Medicines and medical equipment",
	"VATEX-SA-36": "Qualifying metals",
	"VATEX-SA-MLTRY": "supply of qualified military goods",
};
export type Vat =
	| { category: "S"; reasonCode?: never; reason?: never }
	| { category: "Z"; reasonCode: keyof typeof zero; reason?: never }
	| { category: "E"; reasonCode: keyof typeof exempt; reason?: never }
	| { category: "O"; reasonCode: "VATEX-SA-OOS"; reason: string };

export function validateVat(input: Vat | undefined, key: string): Vat {
	if (input === undefined) return { category: "S" };
	if (
		!input ||
		typeof input !== "object" ||
		Object.keys(input).some(
			(k) => !["category", "reasonCode", "reason"].includes(k),
		)
	)
		throw Error(`invalid ${key}`);
	const { category, reasonCode, reason } = input;
	if (category === "O") {
		field(reason, `${key}.reason`);
		if (reasonCode === "VATEX-SA-OOS") return input;
	} else if (reason === undefined) {
		if (category === "S" && reasonCode === undefined) return input;
		if (category === "Z" || category === "E") {
			field(reasonCode, `${key}.reasonCode`);
			if (Object.hasOwn(category === "Z" ? zero : exempt, reasonCode))
				return input;
		}
	}
	throw Error(`invalid ${key} category or reason`);
}
export function reasonText(v: Exclude<Vat, { category: "S" }>) {
	if (v.category === "O") return v.reason;
	return v.category === "Z" ? zero[v.reasonCode] : exempt[v.reasonCode];
}
