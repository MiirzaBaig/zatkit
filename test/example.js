import { nextChain } from "../dist/index.js";
export const order = {
	id: "INV-1",
	uuid: "8e6000cf-1a98-4174-b3e7-b5d5954bc10d",
	deliveryDate: "2026-01-01",
	paymentCode: "10",
	issuedAt: "2026-01-01T10:30:00Z",
	seller: {
		name: "شركة & Co",
		vat: "399999999999993",
		crn: "1010123456",
		street: "King",
		building: "1234",
		city: "Riyadh",
		district: "North",
		postal: "12345",
	},
	chain: nextChain(),
	profile: "simplified",
	kind: "invoice",
	lines: [{ name: "a < b", quantity: "1", price: "1.005", discount: "0.01" }],
};
export const mixed = [
	{ name: "supplies", price: "100", quantity: "1" },
	{
		name: "medicine",
		price: "40",
		quantity: "1",
		vat: { category: "Z", reasonCode: "VATEX-SA-35" },
	},
];
export const other = [
	{
		name: "insurance",
		price: "25",
		quantity: "1",
		vat: { category: "E", reasonCode: "VATEX-SA-29-7" },
	},
	{
		name: "outside scope",
		price: "10",
		quantity: "1",
		vat: {
			category: "O",
			reasonCode: "VATEX-SA-OOS",
			reason: "Outside scope of VAT",
		},
	},
];
export const adjusted = {
	lines: mixed,
	adjustments: [
		{ kind: "allowance", category: "S", reason: "discount", amount: "0.07" },
		{ kind: "allowance", category: "Z", reason: "discount", amount: "0.03" },
		{
			kind: "charge",
			category: "S",
			reasonCode: "LF",
			reason: "Legalisation fee",
			amount: "1.00",
		},
	],
	rounding: "-0.04",
};
export const prepaid = {
	lines: [{ name: "goods", quantity: "1", price: "2000" }],
	adjustments: [
		{ kind: "allowance", amount: "100", reason: "discount", category: "S" },
	],
	advances: [
		{
			id: "a1",
			uuid: "a79760f7-2f48-4da9-85a5-40459a147c80",
			issuedAt: "2025-12-01T10:00:00Z",
			net: "600",
		},
		{
			id: "a2",
			uuid: "b79760f7-2f48-4da9-85a5-40459a147c81",
			issuedAt: "2025-12-02T10:00:00Z",
			net: "400",
		},
	],
};
