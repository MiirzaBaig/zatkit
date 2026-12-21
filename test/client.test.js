import assert from "node:assert/strict";
import test from "node:test";
import {
	createClient,
	createInvoice,
	GatewayError,
	hashInvoice,
} from "../dist/index.js";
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
test("a lost response is never automatically retried", async () => {
	let attempts = 0;
	const client = createClient(
		"sandbox",
		async (_url, { signal }) => {
			attempts++;
			return new Promise((_, reject) =>
				signal.addEventListener("abort", () =>
					reject(Error("hidden transport detail")),
				),
			);
		},
		{ timeoutMs: 15 },
	);
	await assert.rejects(client.report(invoice, auth), {
		reason: "timeout",
		message: "ZATCA delivery unknown (timeout)",
	});
	assert.equal(attempts, 1);
});
test("cancel before dispatch and classify gateway failures", async () => {
	const signal = AbortSignal.abort();
	let calls = 0;
	const cancelled = createClient(
		"sandbox",
		async () => {
			calls++;
		},
		{ signal },
	);
	await assert.rejects(cancelled.report(invoice, auth));
	assert.equal(calls, 0);
	for (const [status, kind] of [
		[401, "authentication"],
		[429, "rate-limit"],
		[503, "unknown"],
		[400, "rejected"],
	]) {
		const client = createClient(
			"sandbox",
			async () => new Response("failure", { status }),
		);
		await assert.rejects(client.report(invoice, auth), (e) => e.kind === kind);
	}
});
test("fail closed on malformed or changed clearance data", async () => {
	for (const xml of [
		"invalid",
		invoice.xml.replace("1.15", "9.99"),
		invoice.xml.replace(order.uuid, "different"),
	]) {
		const client = createClient("sandbox", async () =>
			Response.json({
				clearanceStatus: "CLEARED",
				clearedInvoice: Buffer.from(xml).toString("base64"),
			}),
		);
		await assert.rejects(client.clear(invoice, auth), {
			reason: "invalid-response",
		});
	}
});
test("reject duplicate and unrelated invoice identifiers before sending", async () => {
	const client = createClient("sandbox", async () =>
		assert.fail("unexpected request"),
	);
	const id = `<cbc:UUID>${invoice.uuid}</cbc:UUID>`;
	for (const replacement of [
		id + id,
		id.replaceAll("cbc:", "cac:"),
		`<!--${id}-->`,
	]) {
		const xml = invoice.xml.replace(id, replacement);
		await assert.rejects(
			client.clear({ ...invoice, xml, hash: hashInvoice(xml) }, auth),
			/inconsistent/,
		);
	}
});
test("redact echoed authentication data in diagnostics", async () => {
	const client = createClient("sandbox", async () =>
		Response.json(
			{
				errors: [
					{
						code: "denied",
						message: `${auth.secret} ${auth.binarySecurityToken}`,
					},
				],
			},
			{ status: 401 },
		),
	);
	await assert.rejects(
		client.report(invoice, auth),
		(e) => e.errors[0].message === "[redacted] [redacted]",
	);
});
test("keep credentials in the issuing environment", async () => {
	const sandbox = createClient("sandbox", async () => Response.json(auth));
	const issued = await sandbox.compliance("csr", "mock-code");
	const other = createClient("simulation", async () =>
		assert.fail("unexpected request"),
	);
	await assert.rejects(other.production(issued), /environment mismatch/);
	await assert.rejects(other.clear(invoice, issued), /environment mismatch/);
});
test("missing clearance payload leaves delivery unknown", async () => {
	const client = createClient("sandbox", async () =>
		Response.json({ clearanceStatus: "CLEARED" }),
	);
	await assert.rejects(client.clear(invoice, auth), {
		reason: "invalid-response",
	});
});
