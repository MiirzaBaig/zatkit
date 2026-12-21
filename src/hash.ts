import { createHash } from "node:crypto";
import { DOMParser, type Element, type Node } from "@xmldom/xmldom";
import { escapeXml, ns } from "./builder.js";

function omitted(e: Element) {
	if (e.namespaceURI === ns.ext && e.localName === "UBLExtensions") return true;
	if (e.namespaceURI !== ns.cac) return false;
	return (
		e.localName === "Signature" ||
		(e.localName === "AdditionalDocumentReference" &&
			Array.from(e.getElementsByTagNameNS(ns.cbc, "ID")).some(
				(n) => n.parentNode === e && n.textContent === "QR",
			))
	);
}
function attr(s: string) {
	return s
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll('"', "&quot;")
		.replaceAll("\r", "&#xD;")
		.replaceAll("\n", "&#xA;")
		.replaceAll("\t", "&#x9;");
}
// inclusive canonical form for ubl with unqualified attributes
function render(node: Node, inherited: Map<string, string>, depth = 0): string {
	if (depth > 100) throw Error("invoice nesting too deep");
	if (node.nodeType === 8) return "";
	if (node.nodeType === 3 || node.nodeType === 4)
		return escapeXml(node.nodeValue ?? "").replaceAll("\r", "&#xD;");
	if (node.nodeType !== 1) throw Error("unsupported XML node");
	const e = node as Element;
	if (omitted(e)) return "";
	const scope = new Map(inherited);
	const attrs: string[] = [],
		declarations: string[] = [];
	for (const item of Array.from(e.attributes)) {
		const { name, value } = item;
		if (name === "xmlns" || name.startsWith("xmlns:")) {
			if (scope.get(name) === value) continue;
			if (value && !/^[a-z][a-z0-9+.-]*:/i.test(value))
				throw Error("relative namespace");
			scope.set(name, value);
			declarations.push(`${name}="${attr(value)}"`);
		} else {
			if (item.namespaceURI) throw Error("unsupported qualified attribute");
			attrs.push(`${name}="${attr(value)}"`);
		}
	}
	const start = [
		e.tagName,
		...declarations.sort(byName),
		...attrs.sort(byName),
	].join(" ");
	return `<${start}>${Array.from(e.childNodes, (n) => render(n, scope, depth + 1)).join("")}</${e.tagName}>`;
}
function parse(xml: string) {
	if (Buffer.byteLength(xml) > 10 * 1024 * 1024)
		throw Error("invoice too large");
	if (/<!DOCTYPE|<\?(?!xml\s)/i.test(xml))
		throw Error("unsupported XML markup");
	const root = new DOMParser({
		onError: () => {
			throw Error("invalid XML");
		},
	}).parseFromString(xml, "application/xml").documentElement;
	if (!root || root.namespaceURI !== ns.invoice || root.localName !== "Invoice")
		throw Error("expected UBL invoice");
	return root;
}
function digest(root: Element) {
	return createHash("sha256").update(render(root, new Map())).digest("base64");
}
function byName(a: string, b: string) {
	return a.slice(0, a.indexOf("=")) < b.slice(0, b.indexOf("=")) ? -1 : 1;
}

export function hashInvoice(xml: string) {
	return digest(parse(xml));
}
export function verifyInvoice(xml: string, uuid: string, hash: string) {
	const root = parse(xml);
	const ids = Array.from(root.childNodes).filter(
		(n) => n.nodeType === 1 && (n as Element).localName === "UUID",
	) as Element[];
	const [id] = ids;
	if (
		!uuid ||
		ids.length !== 1 ||
		!id ||
		id.namespaceURI !== ns.cbc ||
		id.childNodes.length !== 1 ||
		id.firstChild?.nodeType !== 3 ||
		id.textContent !== uuid ||
		digest(root) !== hash
	)
		throw Error("inconsistent invoice");
}
