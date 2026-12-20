import { secp256k1 } from "@noble/curves/secp256k1.js";
export function publicKeyDer(key: Uint8Array) {
	const prefix = Buffer.from(
		"3056301006072a8648ce3d020106052b8104000a034200",
		"hex",
	);
	return Buffer.concat([prefix, secp256k1.getPublicKey(key, false)]);
}
export function signBytes(message: Uint8Array, key: Uint8Array) {
	return Buffer.from(
		secp256k1.sign(message, key, { format: "der", prehash: true }),
	);
}
