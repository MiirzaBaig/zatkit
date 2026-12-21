export interface ClientOptions {
	timeoutMs?: number;
	signal?: AbortSignal;
}
export class DeliveryError extends Error {
	constructor(
		readonly reason: "timeout" | "cancelled" | "network" | "invalid-response",
	) {
		super(`ZATCA delivery unknown (${reason})`);
	}
}

const maxResponse = 16 * 1024 * 1024;
async function readBody(response: Response) {
	const reader = response.body?.getReader();
	if (!reader) return null;
	const decoder = new TextDecoder("utf-8", { fatal: true });
	let size = 0,
		text = "";
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > maxResponse) {
			await reader.cancel();
			throw new DeliveryError("invalid-response");
		}
		text += decoder.decode(value, { stream: true });
	}
	try {
		return JSON.parse(text + decoder.decode());
	} catch {
		return null;
	}
}

export async function request(
	transport: typeof fetch,
	url: string,
	init: RequestInit,
	{ timeoutMs = 30000, signal }: ClientOptions,
) {
	if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647)
		throw Error("invalid timeoutMs");
	signal?.throwIfAborted();
	const controller = new AbortController();
	const cancel = () => controller.abort();
	signal?.addEventListener("abort", cancel, { once: true });
	const timer = setTimeout(cancel, timeoutMs);
	try {
		const response = await transport(url, {
			...init,
			signal: controller.signal,
		});
		const data = await readBody(response);
		return { response, data };
	} catch (e) {
		if (e instanceof DeliveryError) throw e;
		throw new DeliveryError(
			signal?.aborted
				? "cancelled"
				: controller.signal.aborted
					? "timeout"
					: "network",
		);
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", cancel);
	}
}
