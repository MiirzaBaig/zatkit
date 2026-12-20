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
