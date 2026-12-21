import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { isMainThread, Worker, workerData } from "node:worker_threads";
import { hashInvoice, nextChain } from "zatkit";
import { order } from "../test/example.js";
import { openOutbox } from "./outbox.mjs";

function worker(data) {
	return new Promise((resolve, reject) => {
		const w = new Worker(new URL(import.meta.url), { workerData: data });
		w.on("error", reject);
		w.on("exit", (code) => (code ? reject(Error("worker failed")) : resolve()));
	});
}
if (!isMainThread) {
	const store = openOutbox(workerData.path);
	for (const sale of workerData.sales) store.issue("A", sale.id, sale);
	store.close();
} else
	test("two writers, replay, rollback and recovery", async (t) => {
		const dir = mkdtempSync(join(tmpdir(), "zatkit-"));
		t.after(() => rmSync(dir, { recursive: true, force: true }));
		const path = join(dir, "sales.sqlite");
		const sales = Array.from({ length: 100 }, (_, i) => ({
			...order,
			profile: "standard",
			buyer: order.seller,
			id: String(i),
			uuid: randomUUID(),
		}));
		await Promise.all([
			worker({ path, sales }),
			worker({ path, sales: sales.toReversed() }),
		]);
		let store = openOutbox(path);
		const rows = sales
			.map((s) => store.issue("A", s.id, s))
			.sort((a, b) => a.counter - b.counter);
		let chain = nextChain();
		for (const row of rows) {
			assert.equal(row.counter, chain.counter);
			assert.ok(row.xml.includes(`>${chain.previous}<`));
			assert.equal(hashInvoice(row.xml), row.hash);
			chain = nextChain(row);
		}
		assert.throws(() => store.issue("A", "duplicate", sales[0]));
		assert.equal(
			store.issue("A", "next", { ...sales[0], uuid: randomUUID() }).counter,
			101,
		);
		assert.equal(
			store.issue("B", "0", { ...sales[0], uuid: randomUUID() }).counter,
			1,
		);
		let attempts = 0;
		const client = {
			clear: async () => {
				attempts++;
				throw Error("lost response");
			},
		};
		await assert.rejects(store.deliver("A", "0", client), /lost response/);
		store.close();
		store = openOutbox(path);
		assert.equal((await store.deliver("A", "0", client)).state, "sending");
		assert.equal(attempts, 1);
		await store.deliver("A", "1", {
			clear: async () => ({ result: "cleared", xml: "returned xml" }),
		});
		assert.equal(store.get("A", "1").cleared, "returned xml");
		store.close();
	});
