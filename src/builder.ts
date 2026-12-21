import { money } from "./fields.js";
import { type Order, type Party, validateOrder } from "./order.js";
import type { Totals } from "./totals.js";
import { reasonText, type Vat } from "./vat.js";

const base = "urn:oasis:names:specification:ubl:schema:xsd:";
export const ns = {
	cac: `${base}CommonAggregateComponents-2`,
	cbc: `${base}CommonBasicComponents-2`,
	ext: `${base}CommonExtensionComponents-2`,
	invoice: `${base}Invoice-2`,
};
export const escapeXml = (s: string) =>
	s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const a = (key: string, value: string) => `<cac:${key}>${value}</cac:${key}>`;
const b = (key: string, value: string, attrs = "") =>
	`<cbc:${key}${attrs}>${escapeXml(value)}</cbc:${key}>`;
const id = (s: string) => b("ID", s);
const amounts = (currency: string) => (key: string, n: bigint) =>
	b(key, money(n), ` currencyID="${currency}"`);
const scheme = a("TaxScheme", id("VAT"));
function category(tax: Vat, breakdown = false) {
	const reason =
		breakdown && tax.category !== "S"
			? b("TaxExemptionReasonCode", tax.reasonCode) +
				b("TaxExemptionReason", reasonText(tax))
			: "";
	return (
		id(tax.category) +
		b("Percent", tax.category === "S" ? "15.00" : "0.00") +
		reason +
		scheme
	);
}
function party(p: Party, crn?: string) {
	const address =
		b("StreetName", p.street) +
		b("BuildingNumber", p.building) +
		b("CitySubdivisionName", p.district) +
		b("CityName", p.city) +
		b("PostalZone", p.postal) +
		a("Country", b("IdentificationCode", "SA"));
	return a(
		"Party",
		(crn ? a("PartyIdentification", b("ID", crn, ' schemeID="CRN"')) : "") +
			a("PostalAddress", address) +
			a("PartyTaxScheme", b("CompanyID", p.vat) + scheme) +
			a("PartyLegalEntity", b("RegistrationName", p.name)),
	);
}
export const attachment = (key: string, value: string) =>
	a(
		"AdditionalDocumentReference",
		id(key) +
			a(
				"Attachment",
				b("EmbeddedDocumentBinaryObject", value, ' mimeCode="text/plain"'),
			),
	);
function totals({
	currency,
	vatSar,
	net,
	vat,
	groups,
	payable,
	prepaid,
	entries,
	allowances,
	charges,
	rounding,
}: Totals) {
	const amount = amounts(currency);
	const tax = amount("TaxAmount", vat);
	const sub = groups
		.map((g) =>
			a(
				"TaxSubtotal",
				amount("TaxableAmount", g.net) +
					amount("TaxAmount", g.vat) +
					a("TaxCategory", category(g.tax, true)),
			),
		)
		.join("");
	return (
		entries
			.map((e) =>
				a(
					"AllowanceCharge",
					b("ChargeIndicator", String(e.charge)) +
						(e.code ? b("AllowanceChargeReasonCode", e.code) : "") +
						b("AllowanceChargeReason", e.reason) +
						amount("Amount", e.value) +
						a("TaxCategory", category(e.tax)),
				),
			)
			.join("") +
		a("TaxTotal", amounts("SAR")("TaxAmount", vatSar)) +
		a("TaxTotal", tax + sub) +
		a(
			"LegalMonetaryTotal",
			amount("LineExtensionAmount", net + allowances - charges) +
				amount("TaxExclusiveAmount", net) +
				amount("TaxInclusiveAmount", net + vat) +
				(allowances ? amount("AllowanceTotalAmount", allowances) : "") +
				(charges ? amount("ChargeTotalAmount", charges) : "") +
				(prepaid ? amount("PrepaidAmount", prepaid) : "") +
				(rounding ? amount("PayableRoundingAmount", rounding) : "") +
				amount("PayableAmount", payable),
		)
	);
}
function advanceLines({ advances, lines, currency }: Totals) {
	const amount = amounts(currency);
	const standard = category({ category: "S" });
	return advances
		.map(({ item, net, vat }, i) => {
			const ref =
				id(item.id) +
				b("UUID", item.uuid) +
				b("IssueDate", item.issuedAt.slice(0, 10)) +
				b("IssueTime", item.issuedAt.slice(11)) +
				b("DocumentTypeCode", "386");
			const sub =
				amount("TaxableAmount", net) +
				amount("TaxAmount", vat) +
				a("TaxCategory", standard);
			const tax =
				amount("TaxAmount", 0n) +
				amount("RoundingAmount", 0n) +
				a("TaxSubtotal", sub);
			return a(
				"InvoiceLine",
				id(String(lines.length + i + 1)) +
					b("InvoicedQuantity", "0.000000", ' unitCode="PCE"') +
					amount("LineExtensionAmount", 0n) +
					a("DocumentReference", ref) +
					a("TaxTotal", tax) +
					a(
						"Item",
						b("Name", "Advance payment") + a("ClassifiedTaxCategory", standard),
					) +
					a("Price", amount("PriceAmount", 0n)),
			);
		})
		.join("");
}
export function buildInvoice(o: Order) {
	return renderInvoice(o, validateOrder(o));
}
export function renderInvoice(o: Order, result: Totals) {
	const { lines, currency } = result;
	const amount = amounts(currency);
	const date = o.issuedAt.slice(0, 10);
	const code = { invoice: "388", advance: "386", credit: "381", debit: "383" }[
		o.kind
	];
	const note = o.kind === "credit" || o.kind === "debit";
	const type = o.profile === "standard" ? "01" : "02";
	const header =
		b("ProfileID", "reporting:1.0") +
		id(o.id) +
		b("UUID", o.uuid) +
		b("IssueDate", date) +
		b("IssueTime", o.issuedAt.slice(11)) +
		b("InvoiceTypeCode", code, ` name="${type}00000"`) +
		b("DocumentCurrencyCode", currency) +
		b("TaxCurrencyCode", "SAR");
	const refs =
		(!note
			? ""
			: a("BillingReference", a("InvoiceDocumentReference", id(o.original)))) +
		a(
			"AdditionalDocumentReference",
			id("ICV") + b("UUID", String(o.chain.counter)),
		) +
		attachment("PIH", o.chain.previous);
	const parties =
		a("AccountingSupplierParty", party(o.seller, o.seller.crn)) +
		a("AccountingCustomerParty", o.buyer ? party(o.buyer) : "");
	const payment =
		a("Delivery", b("ActualDeliveryDate", o.deliveryDate)) +
		a(
			"PaymentMeans",
			b("PaymentMeansCode", o.paymentCode) +
				(!note ? "" : b("InstructionNote", o.reason)),
		);
	const items = lines
		.map(({ line, net, discount, vat, tax: classification }, i) => {
			const allowance = discount
				? a(
						"AllowanceCharge",
						b("ChargeIndicator", "false") +
							b("AllowanceChargeReason", "discount") +
							amount("Amount", discount),
					)
				: "";
			const tax = a(
				"TaxTotal",
				amount("TaxAmount", vat) + amount("RoundingAmount", net + vat),
			);
			const item = a(
				"Item",
				b("Name", line.name) +
					a("ClassifiedTaxCategory", category(classification)),
			);
			return a(
				"InvoiceLine",
				id(String(i + 1)) +
					b("InvoicedQuantity", line.quantity, ' unitCode="PCE"') +
					amount("LineExtensionAmount", net) +
					allowance +
					tax +
					item +
					a("Price", b("PriceAmount", line.price, ` currencyID="${currency}"`)),
			);
		})
		.join("");
	return `<Invoice xmlns="${ns.invoice}" xmlns:cac="${ns.cac}" xmlns:cbc="${ns.cbc}" xmlns:ext="${ns.ext}">${header}${refs}${parties}${payment}${totals(result)}${items}${advanceLines(result)}</Invoice>`;
}
