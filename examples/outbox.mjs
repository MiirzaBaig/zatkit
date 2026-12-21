import { DatabaseSync } from "node:sqlite";
import { createInvoice, nextChain } from "zatkit";

export function openOutbox(path) {
	const db = new DatabaseSync(path);
	db.exec(`
 pragma busy_timeout = 10000;
 create table if not exists documents(
  device text not null, operation text not null,
  counter integer not null, uuid text unique not null,
  xml text not null, hash text not null, qr text,
  state text not null default 'pending', cleared text,
  primary key(device,operation), unique(device,counter)
 ) strict;
 `);
	const lookup = db.prepare(
		"select * from documents where device=? and operation=?",
	);
	const latest = db.prepare(
		"select counter,hash from documents where device=? order by counter desc limit 1",
	);
	const insert = db.prepare(
		"insert into documents(device,operation,counter,uuid,xml,hash,qr) values(?,?,?,?,?,?,?)",
	);
	const claim = db.prepare(
		"update documents set state='sending' where device=? and operation=? and state='pending' returning *",
	);
	const finish = db.prepare(
		"update documents set state=?, cleared=? where device=? and operation=? and state='sending'",
	);
	function issue(device, operation, order) {
		db.exec("begin immediate");
		try {
			const saved = lookup.get(device, operation);
			if (saved && saved.uuid !== order.uuid)
				throw Error("operation already assigned");
			if (!saved) {
				const chain = nextChain(latest.get(device));
				const { xml, hash, qr } = createInvoice({ ...order, chain });
				insert.run(device, operation, chain.counter, order.uuid, xml, hash, qr);
			}
			const row = saved ?? lookup.get(device, operation);
			db.exec("commit");
			return row;
		} catch (error) {
			db.exec("rollback");
			throw error;
		}
	}
	async function deliver(device, operation, client, auth) {
		const row = claim.get(device, operation);
		if (!row) return lookup.get(device, operation);
		// a lost response leaves the row in sending for reconciliation
		const result = row.qr
			? await client.report(row, auth)
			: await client.clear(row, auth);
		finish.run(result.result, result.xml ?? null, device, operation);
		return result;
	}
	return {
		issue,
		deliver,
		get: (device, operation) => lookup.get(device, operation),
		close: () => db.close(),
	};
}
