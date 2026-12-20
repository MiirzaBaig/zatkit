import assert from "node:assert/strict";
import test from "node:test";
import { createClient, createInvoice, GatewayError } from "../dist/index.js";
import { order } from "./example.js";

const invoice = {
	...createInvoice({ ...order, profile: "standard", buyer: order.seller }),
	uuid: order.uuid,
};
const auth = { binarySecurityToken: "token", secret: "fake", requestID: "42" };
test("mock onboarding, warnings and clearance", async () => {
	const calls = [];
	const client = createClient("sandbox", async (url, init) => {
		calls.push({ url, ...init });
		if (url.endsWith("compliance") || url.endsWith("csids"))
			return Response.json(auth);
		return Response.json(
			{
				validationResults: {
					status: "WARNING",
					warningMessages: [{ code: "w", message: "test" }],
				},
				reportingStatus: "REPORTED",
				clearanceStatus: "CLEARED",
				clearedInvoice: Buffer.from(invoice.xml).toString("base64"),
			},
			{ status: 202 },
		);
	});
	const first = await client.compliance("csr", "mock-code");
	assert.equal(calls[0].headers.OTP, "mock-code");
	assert.equal((await client.check(invoice, first)).result, "checked");
	const second = await client.production(first);
	assert.equal((await client.report(invoice, second)).warnings[0].code, "w");
	assert.equal((await client.clear(invoice, second)).xml, invoice.xml);
	assert.equal(calls[4].headers["Clearance-Status"], "1");
	assert.equal(JSON.parse(calls[4].body).uuid, order.uuid);
	assert.equal(calls[4].redirect, "manual");
});
test("reject wrong uuid, auth failures and negative business results", async () => {
	for (const status of [200, 401, 500]) {
		const client = createClient("sandbox", async () =>
			Response.json({ reportingStatus: "NOT_REPORTED" }, { status }),
		);
		await assert.rejects(client.report(invoice, auth), GatewayError);
		await assert.rejects(
			client.report({ ...invoice, uuid: "wrong" }, auth),
			/inconsistent/,
		);
	}
});
test("disabled clearance never follows a redirect", async () => {
	const client = createClient(
		"sandbox",
		async () => new Response(null, { status: 303 }),
	);
	assert.equal((await client.clear(invoice, auth)).result, "disabled");
	await assert.rejects(client.report(invoice, auth), GatewayError);
});
test("preserve warnings alongside reporting errors", async () => {
	const warning = {
		code: "certificate-issuer-name",
		message: "issuer mismatch",
	};
	const error = { code: "certificate-permissions", message: "seller mismatch" };
	const client = createClient("sandbox", async () =>
		Response.json(
			{
				reportingStatus: "NOT_REPORTED",
				validationResults: {
					status: "ERROR",
					warningMessages: [warning],
					errorMessages: [error],
				},
			},
			{ status: 400 },
		),
	);
	await assert.rejects(client.report(invoice, auth), {
		status: 400,
		errors: [error],
		warnings: [warning],
	});
});
test("retain onboarding diagnostics without attaching the response", async () => {
	const client = createClient("sandbox", async () =>
		Response.json(
			{
				errors: [{ errorCode: "Invalid-CSR", errorMessage: "invalid request" }],
				secret: "ignored",
			},
			{ status: 400 },
		),
	);
	await assert.rejects(client.compliance("csr", "test"), (e) => {
		assert.deepEqual(e.errors, [
			{ code: "Invalid-CSR", message: "invalid request" },
		]);
		assert.equal("secret" in e, false);
		return true;
	});
});
