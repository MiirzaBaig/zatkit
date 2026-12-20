import { createHash, type X509Certificate } from "node:crypto";
import { escapeXml } from "./builder.js";

const ds = "http://www.w3.org/2000/09/xmldsig#";
const xades = "http://uri.etsi.org/01903/v1.3.2#";
const method =
	'<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>';
const canon = "http://www.w3.org/2006/12/xml-c14n11";
const urn = "urn:oasis:names:specification:ubl:";
const enveloped = `${urn}dsig:enveloped:xades`;
export const marker = `<cac:Signature><cbc:ID>${urn}signature:Invoice</cbc:ID><cbc:SignatureMethod>${enveloped}</cbc:SignatureMethod></cac:Signature>`;

function hexDigest(s: string) {
	return Buffer.from(createHash("sha256").update(s).digest("hex")).toString(
		"base64",
	);
}
export function properties(cert: X509Certificate, time: string) {
	const issuer = escapeXml(cert.issuer.split("\n").reverse().join(", "));
	const serial = BigInt(`0x${cert.serialNumber}`);
	const digest = hexDigest(cert.raw.toString("base64"));
	// whitespace is part of the sdk digest
	const xml = `<xades:SignedProperties Id="xadesSignedProperties">
                                    <xades:SignedSignatureProperties>
                                        <xades:SigningTime>${time}</xades:SigningTime>
                                        <xades:SigningCertificate>
                                            <xades:Cert>
                                                <xades:CertDigest>
                                                    ${method}
                                                    <ds:DigestValue>${digest}</ds:DigestValue>
                                                </xades:CertDigest>
                                                <xades:IssuerSerial>
                                                    <ds:X509IssuerName>${issuer}</ds:X509IssuerName>
                                                    <ds:X509SerialNumber>${serial}</ds:X509SerialNumber>
                                                </xades:IssuerSerial>
                                            </xades:Cert>
                                        </xades:SigningCertificate>
                                    </xades:SignedSignatureProperties>
                                </xades:SignedProperties>`;
	const standalone = xml
		.replace(
			"<xades:SignedProperties ",
			`<xades:SignedProperties xmlns:xades="${xades}" `,
		)
		.replace(/<ds:(\w+)/g, `<ds:$1 xmlns:ds="${ds}"`);
	return { xml, digest: hexDigest(standalone) };
}
function signedInfo(hash: string, digest: string) {
	const transforms = [
		"ext:UBLExtensions",
		"cac:Signature",
		"cac:AdditionalDocumentReference[cbc:ID='QR']",
	]
		.map(
			(path) =>
				`<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>not(//ancestor-or-self::${path})</ds:XPath></ds:Transform>`,
		)
		.join("");
	return `<ds:SignedInfo>
<ds:CanonicalizationMethod Algorithm="${canon}"/>
<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"/>
<ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>${transforms}<ds:Transform Algorithm="${canon}"/></ds:Transforms>${method}<ds:DigestValue>${hash}</ds:DigestValue></ds:Reference>
<ds:Reference Type="${ds}SignatureProperties" URI="#xadesSignedProperties">${method}<ds:DigestValue>${digest}</ds:DigestValue></ds:Reference>
</ds:SignedInfo>`;
}
export function extension(
	cert: X509Certificate,
	time: string,
	hash: string,
	signature: string,
) {
	const props = properties(cert, time);
	const schema = `${urn}schema:xsd:`;
	return `<ext:UBLExtensions><ext:UBLExtension>
<ext:ExtensionURI>${enveloped}</ext:ExtensionURI>
<ext:ExtensionContent>
<sig:UBLDocumentSignatures xmlns:sig="${schema}CommonSignatureComponents-2" xmlns:sac="${schema}SignatureAggregateComponents-2" xmlns:sbc="${schema}SignatureBasicComponents-2">
<sac:SignatureInformation>
<cbc:ID>${urn}signature:1</cbc:ID>
<sbc:ReferencedSignatureID>${urn}signature:Invoice</sbc:ReferencedSignatureID>
<ds:Signature xmlns:ds="${ds}" Id="signature">
${signedInfo(hash, props.digest)}
<ds:SignatureValue>${signature}</ds:SignatureValue>
<ds:KeyInfo><ds:X509Data><ds:X509Certificate>${cert.raw.toString("base64")}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>
<ds:Object><xades:QualifyingProperties xmlns:xades="${xades}" Target="signature">${props.xml}</xades:QualifyingProperties></ds:Object>
</ds:Signature></sac:SignatureInformation></sig:UBLDocumentSignatures>
</ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>`;
}
