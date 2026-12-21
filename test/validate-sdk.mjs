import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createPrivateKey, randomUUID, X509Certificate } from "node:crypto";
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInvoice } from "../dist/index.js";
import { adjusted, mixed, order, other, prepaid } from "./example.js";

const samples = process.env.ZATCA_SAMPLES;
assert.ok(
	samples,
	"set ZATCA_SAMPLES to the official SDK Data/Samples directory",
);
const root = resolve(samples, "../..");
const apps = join(root, "Apps");
const configDir = join(root, "Configuration");
const read = (dir, file) => readFileSync(join(dir, file), "utf8");
const { version } = JSON.parse(read(apps, "global.json"));
assert.equal(version, "238-R4.0.0");
const defaults = JSON.parse(read(configDir, "defaults.json"));
const paths = Object.fromEntries(
	Object.entries(defaults).map(([k, v]) => [k, resolve(configDir, v)]),
);
const initial = readFileSync(paths.pihPath);
const load = (path) => Buffer.from(readFileSync(path, "utf8"), "base64");
const certificate = new X509Certificate(load(paths.certPath));
const key = createPrivateKey({
	key: load(paths.privateKeyPath),
	type: "sec1",
	format: "der",
});
const privateKey = Buffer.from(key.export({ format: "jwk" }).d, "base64url");
const work = mkdtempSync(join(tmpdir(), "zatca-validation-"));
const config = join(work, "config.json");
const pihPath = join(work, "pih.txt");

function validate(path, expected) {
	writeFileSync(pihPath, initial);
	const output = execFileSync(
		process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin/java") : "java",
		[
			"-Djdk.sunec.disableNative=false",
			"-jar",
			join(apps, `zatca-einvoicing-sdk-${version}.jar`),
			"--globalVersion",
			version,
			"-validate",
			"-invoice",
			path,
		],
		{
			cwd: work,
			encoding: "utf8",
			env: { ...process.env, FATOORA_HOME: apps, SDK_CONFIG: config },
		},
	);
	const invalid = path.endsWith("_Error.xml");
	assert.ok(
		output.includes(
			`GLOBAL VALIDATION RESULT = ${invalid ? "FAILED" : "PASSED"}`,
		),
		output,
	);
	if (invalid)
		assert.ok(
			output.includes(path.includes("Simplified") ? "BR-CO-04" : "BR-KSA-84"),
			output,
		);
	if (expected.includes("KSA")) assert.doesNotMatch(output, /\[WARN\]/);
	for (const stage of expected)
		assert.ok(output.includes(`[${stage}] validation result : PASSED`), output);
	console.log(path, invalid ? "rejected as expected" : "passed");
}
try {
	writeFileSync(config, JSON.stringify({ ...paths, pihPath }));
	const files = readdirSync(samples, { recursive: true }).filter((f) =>
		f.endsWith(".xml"),
	);
	assert.equal(files.length, 26);
	for (const file of files) validate(resolve(samples, file), ["XSD", "PIH"]);
	for (const profile of ["standard", "simplified"])
		for (const kind of ["invoice", "credit", "debit"]) {
			const request = {
				...order,
				seller: { ...order.seller, vat: "399999999900003" },
				uuid: randomUUID(),
				profile,
				kind,
				original: "42",
				reason: "return",
				buyer:
					profile === "standard"
						? { ...order.seller, vat: "311111111111113" }
						: undefined,
				credentials: { certificate, privateKey },
			};
			for (const [name, changes] of Object.entries({
				base: {},
				mixed: { lines: mixed },
				combined: { lines: [...mixed, ...other] },
				adjusted,
				...(kind === "invoice"
					? {
							prepaid,
							foreign: { ...prepaid, currency: "USD", sarPerUnit: "3.75" },
							advance: { kind: "advance" },
						}
					: {}),
			})) {
				const path = join(work, `${profile}-${kind}-${name}.xml`);
				writeFileSync(path, createInvoice({ ...request, ...changes }).xml);
				const stages = ["XSD", "EN", "KSA", "PIH"];
				if (profile === "simplified") stages.push("QR", "SIGNATURE");
				validate(path, stages);
			}
		}
} finally {
	rmSync(work, { recursive: true, force: true });
}
