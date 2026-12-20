import { money, type Order, type Party, validateOrder } from "./order.js";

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
const amount = (key: string, n: bigint) =>
	b(key, money(n), ' currencyID="SAR"');
const scheme = a("TaxScheme", id("VAT"));
const category = id("S") + b("Percent", "15.00") + scheme;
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
function totals(net: bigint, vat: bigint) {
	const tax = amount("TaxAmount", vat);
	const sub = a(
		"TaxSubtotal",
		amount("TaxableAmount", net) + tax + a("TaxCategory", category),
	);
	return (
		a("TaxTotal", tax) +
		a("TaxTotal", tax + sub) +
		a(
			"LegalMonetaryTotal",
			amount("LineExtensionAmount", net) +
				amount("TaxExclusiveAmount", net) +
				amount("TaxInclusiveAmount", net + vat) +
				amount("PayableAmount", net + vat),
		)
	);
}
export function buildInvoice(o: Order) {
	const { lines, net, vat } = validateOrder(o);
	const date = o.issuedAt.slice(0, 10);
	const code = { invoice: "388", credit: "381", debit: "383" }[o.kind];
	const type = o.profile === "standard" ? "01" : "02";
	const header =
		b("ProfileID", "reporting:1.0") +
		id(o.id) +
		b("UUID", o.uuid) +
		b("IssueDate", date) +
		b("IssueTime", o.issuedAt.slice(11)) +
		b("InvoiceTypeCode", code, ` name="${type}00000"`) +
		b("DocumentCurrencyCode", "SAR") +
		b("TaxCurrencyCode", "SAR");
	const refs =
		(o.kind === "invoice"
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
				(o.kind === "invoice" ? "" : b("InstructionNote", o.reason)),
		);
	const items = lines
		.map(({ line, net, discount, vat }, i) => {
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
				b("Name", line.name) + a("ClassifiedTaxCategory", category),
			);
			return a(
				"InvoiceLine",
				id(String(i + 1)) +
					b("InvoicedQuantity", line.quantity, ' unitCode="PCE"') +
					amount("LineExtensionAmount", net) +
					allowance +
					tax +
					item +
					a("Price", b("PriceAmount", line.price, ' currencyID="SAR"')),
			);
		})
		.join("");
	return `<Invoice xmlns="${ns.invoice}" xmlns:cac="${ns.cac}" xmlns:cbc="${ns.cbc}" xmlns:ext="${ns.ext}">${header}${refs}${parties}${payment}${totals(net, vat)}${items}</Invoice>`;
}
