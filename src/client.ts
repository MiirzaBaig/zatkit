import type { Environment } from "./csr.js";
import { verifyInvoice } from "./hash.js";
import { type ClientOptions, DeliveryError, request } from "./transport.js";
export interface Csid {
	environment?: Environment;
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
	get kind() {
		if (this.status === 401 || this.status === 403) return "authentication";
		if (this.status === 429) return "rate-limit";
		if (this.status >= 500 || this.status === 408) return "unknown";
		return "rejected";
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
function messages(value: unknown, sensitive: unknown[]): ValidationMessage[] {
	function clean(raw: unknown) {
		let text = String(raw ?? "");
		for (const secret of sensitive)
			if (typeof secret === "string" && secret)
				text = text.replaceAll(secret, "[redacted]");
		return text;
	}
	if (!Array.isArray(value)) return [];
	return value.map((m) => ({
		code: clean(m?.code ?? m?.errorCode ?? ""),
		message: clean(m?.message ?? m?.errorMessage ?? ""),
	}));
}
export function createClient(
	env: Environment,
	transport: typeof fetch = fetch,
	options: ClientOptions = {},
) {
	if (!Object.hasOwn(paths, env)) throw Error("invalid gateway environment");
	const base = `https://gw-fatoora.zatca.gov.sa/e-invoicing/${paths[env]}/`;
	async function post(
		path: string,
		body: object,
		headers: Record<string, string>,
		auth?: Csid,
	) {
		if (auth?.environment !== undefined && auth.environment !== env)
			throw Error("csid environment mismatch");
		const { response, data } = await request(
			transport,
			base + path,
			{
				method: "POST",
				redirect: "manual",
				headers: {
					"Accept-Version": "V2",
					"Content-Type": "application/json",
					"Accept-Language": "en",
					...headers,
				},
				body: JSON.stringify(body),
			},
			options,
		);
		const status = response.status;
		if (status === 303 && path === "invoices/clearance/single")
			return { status, data: {}, warnings: [] };
		if (response.ok && !data) throw new DeliveryError("invalid-response");
		const validation = data?.validationResults;
		const sensitive = [
			headers.OTP,
			headers.Authorization?.slice(6),
			auth?.binarySecurityToken,
			auth?.secret,
			data?.binarySecurityToken,
			data?.secret,
		];
		const errors = [
			...messages(validation?.errorMessages, sensitive),
			...messages(data?.errors, sensitive),
		];
		const warnings = messages(validation?.warningMessages, sensitive);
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
		auth?: Csid,
	): Promise<Csid> {
		const { status, data, warnings } = await post(path, body, headers, auth);
		const { requestID, binarySecurityToken, secret } = data;
		if (
			!requestID ||
			(typeof requestID !== "string" && typeof requestID !== "number") ||
			typeof binarySecurityToken !== "string" ||
			!binarySecurityToken ||
			typeof secret !== "string" ||
			!secret ||
			(typeof requestID === "number" && !Number.isSafeInteger(requestID))
		)
			throw new GatewayError(status, [], warnings);
		return {
			environment: env,
			requestID: String(requestID),
			binarySecurityToken,
			secret,
		};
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
		verifyInvoice(xml, uuid, hash);
		const body = { invoiceHash: hash, uuid, invoice: encode(xml) };
		const headers: Record<string, string> = basic(auth);
		if (mode !== "check")
			headers["Clearance-Status"] = mode === "clear" ? "1" : "0";
		const { data, status, warnings } = await post(
			paths[mode],
			body,
			headers,
			auth,
		);
		if (status === 303)
			return { status, warnings, result: "disabled" as const };
		if (
			mode === "clear" &&
			data.clearanceStatus === "CLEARED" &&
			typeof data.clearedInvoice === "string"
		) {
			let xml: string;
			try {
				const bytes = Buffer.from(data.clearedInvoice, "base64");
				if (bytes.toString("base64") !== data.clearedInvoice)
					throw Error("invalid base64");
				xml = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
				verifyInvoice(xml, uuid, hash);
			} catch {
				throw new DeliveryError("invalid-response");
			}
			return { status, warnings, result: "cleared" as const, xml };
		}
		if (mode === "report" && data.reportingStatus === "REPORTED")
			return { status, warnings, result: "reported" as const };
		if (
			mode === "check" &&
			["PASS", "WARNING"].includes(data.validationResults?.status)
		)
			return { status, warnings, result: "checked" as const };
		if (
			(mode === "report" && data.reportingStatus === "NOT_REPORTED") ||
			(mode === "clear" && data.clearanceStatus === "NOT_CLEARED")
		)
			throw new GatewayError(status, [], warnings);
		throw new DeliveryError("invalid-response");
	}
	return {
		compliance: (csr: string, otp: string) =>
			issue("compliance", { csr: encode(csr) }, { OTP: otp }),
		production: (auth: Csid) =>
			issue(
				"production/csids",
				{ compliance_request_id: auth.requestID },
				basic(auth),
				auth,
			),
		check: (invoice: Submission, auth: Csid) => submit("check", invoice, auth),
		report: (invoice: Submission, auth: Csid) =>
			submit("report", invoice, auth),
		clear: (invoice: Submission, auth: Csid) => submit("clear", invoice, auth),
	};
}
