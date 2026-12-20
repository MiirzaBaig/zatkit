import type { Environment } from "./csr.js";
import { hashInvoice } from "./hash.js";
export interface Csid {
	binarySecurityToken: string;
	secret: string;
	requestID: string;
}
export interface Submission {
	xml: string;
	hash: string;
	uuid: string;
}
export interface ValidationMessage {
	code: string;
	message: string;
}
export class GatewayError extends Error {
	constructor(
		readonly status: number,
		readonly errors: ValidationMessage[] = [],
		readonly warnings: ValidationMessage[] = [],
	) {
		super(`ZATCA request failed (${status})`);
	}
}
const paths = {
	sandbox: "developer-portal",
	simulation: "simulation",
	production: "core",
};
const encode = (s: string) => Buffer.from(s).toString("base64");
function basic(c: Csid) {
	return {
		Authorization: `Basic ${encode(`${c.binarySecurityToken}:${c.secret}`)}`,
	};
}
function messages(value: unknown): ValidationMessage[] {
	if (!Array.isArray(value)) return [];
	return value.map((m) => ({
		code: String(m?.code ?? m?.errorCode ?? ""),
		message: String(m?.message ?? m?.errorMessage ?? ""),
	}));
}
export function createClient(
	env: Environment,
	transport: typeof fetch = fetch,
) {
	const base = `https://gw-fatoora.zatca.gov.sa/e-invoicing/${paths[env]}/`;
	async function post(
		path: string,
		body: object,
		headers: Record<string, string>,
	) {
		const response = await transport(base + path, {
			method: "POST",
			redirect: "manual",
			headers: {
				"Accept-Version": "V2",
				"Content-Type": "application/json",
				"Accept-Language": "en",
				...headers,
			},
			body: JSON.stringify(body),
		});
		const status = response.status;
		if (status === 303 && path === "invoices/clearance/single")
			return { status, data: {}, warnings: [] };
		const data = await response.json().catch(() => null);
		const validation = data?.validationResults;
		const errors = [
			...messages(validation?.errorMessages),
			...messages(data?.errors),
		];
		const warnings = messages(validation?.warningMessages);
		if (
			!response.ok ||
			!data ||
			errors.length ||
			validation?.status === "ERROR"
		)
			throw new GatewayError(status, errors, warnings);
		return { status, data, warnings };
	}
	async function issue(
		path: string,
		body: object,
		headers: Record<string, string>,
	): Promise<Csid> {
		const { status, data, warnings } = await post(path, body, headers);
		const { requestID, binarySecurityToken, secret } = data;
		if (
			!requestID ||
			typeof binarySecurityToken !== "string" ||
			!binarySecurityToken ||
			typeof secret !== "string" ||
			!secret ||
			(typeof requestID === "number" && !Number.isSafeInteger(requestID))
		)
			throw new GatewayError(status, [], warnings);
		return { requestID: String(requestID), binarySecurityToken, secret };
	}
	async function submit(
		mode: "check" | "report" | "clear",
		invoice: Submission,
		auth: Csid,
	) {
		const paths = {
			check: "compliance/invoices",
			report: "invoices/reporting/single",
			clear: "invoices/clearance/single",
		};
		const { xml, uuid, hash } = invoice;
		if (
			hashInvoice(xml) !== hash ||
			xml.match(/<cbc:UUID>([^<]+)</)?.[1] !== uuid
		)
			throw Error("inconsistent invoice");
		const body = { invoiceHash: hash, uuid, invoice: encode(xml) };
		const headers: Record<string, string> = basic(auth);
		if (mode !== "check")
			headers["Clearance-Status"] = mode === "clear" ? "1" : "0";
		const { data, status, warnings } = await post(paths[mode], body, headers);
		if (status === 303)
			return { status, warnings, result: "disabled" as const };
		if (
			mode === "clear" &&
			data.clearanceStatus === "CLEARED" &&
			typeof data.clearedInvoice === "string"
		) {
			const xml = Buffer.from(data.clearedInvoice, "base64").toString();
			if (hashInvoice(xml) !== hash)
				throw Error("cleared invoice hash mismatch");
			return { status, warnings, result: "cleared" as const, xml };
		}
		if (mode === "report" && data.reportingStatus === "REPORTED")
			return { status, warnings, result: "reported" as const };
		if (
			mode === "check" &&
			["PASS", "WARNING"].includes(data.validationResults?.status)
		)
			return { status, warnings, result: "checked" as const };
		throw new GatewayError(status, [], warnings);
	}
	return {
		compliance: (csr: string, otp: string) =>
			issue("compliance", { csr: encode(csr) }, { OTP: otp }),
		production: (auth: Csid) =>
			issue(
				"production/csids",
				{ compliance_request_id: auth.requestID },
				basic(auth),
			),
		check: (invoice: Submission, auth: Csid) => submit("check", invoice, auth),
		report: (invoice: Submission, auth: Csid) =>
			submit("report", invoice, auth),
		clear: (invoice: Submission, auth: Csid) => submit("clear", invoice, auth),
	};
}
