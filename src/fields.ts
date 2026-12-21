export function field(s: string, key: string, pattern?: RegExp) {
	if (
		typeof s !== "string" ||
		!s.trim() ||
		/[^\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(s) ||
		(pattern && !pattern.test(s))
	)
		throw Error(`invalid ${key}`);
}
export function units(value: string, key: string, digits = 6) {
	field(value, key, new RegExp(`^\\d{1,12}(?:\\.\\d{1,${digits}})?$`));
	const [whole, fraction = ""] = value.split(".");
	return BigInt(whole + fraction.padEnd(digits, "0"));
}
export function money(n: bigint): string {
	if (n < 0n) return `-${money(-n)}`;
	return `${String(n / 100n)}.${String(n % 100n).padStart(2, "0")}`;
}
export function uuid(value: string, key: string) {
	field(value, key, /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i);
}
export function timestamp(value: string, key: string) {
	field(value, key, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
	const date = new Date(value);
	if (
		!Number.isFinite(date.valueOf()) ||
		date.toISOString().replace(".000", "") !== value
	)
		throw Error(`invalid ${key}`);
}
