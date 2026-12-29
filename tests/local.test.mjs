import "fake-indexeddb/auto";
import "tsx/esm";
import test from "node:test";
import assert from "node:assert/strict";
const { Local } = await import("../src/local.ts");
test("local values and outbox survive reopen and roll back together", async () => {
	const db = new Local("test");
	await db.save("week", "0");
	await db.save("week", "0");
	db.close();
	await db.open();
	assert.equal(await db.queue.count(), 1);
	assert.equal((await db.rows.get("week")).value, "0");
	db.queue.hook("creating", () => {
		throw Error("full");
	});
	await assert.rejects(db.save("week", "1"));
	assert.equal((await db.rows.get("week")).value, "0");
	await db.delete();
});
test("v1 upgrade, eviction, malformed reply and attachment rollback", async () => {
	const { default: Dexie } = await import("dexie");
	const legacy = new Dexie("upgrade");
	legacy
		.version(1)
		.stores({ rows: "id", queue: "++seq,&key,id", clashes: "id", meta: "id" });
	await legacy
		.table("queue")
		.add({ key: "old", id: "week", value: "1", version: 0 });
	legacy.close();
	const db = new Local("upgrade");
	assert.equal(await db.pending(), 1);
	await assert.rejects(
		db.sync(async () => ({ changes: [], ack: null })),
		/Invalid sync/,
	);
	assert.equal(await db.pending(), 1);
	await assert.rejects(
		db.attach("x.pdf", new Blob(["text"], { type: "application/pdf" })),
		/matching/,
	);
	db.queue.hook("creating", () => {
		throw Error("full");
	});
	await assert.rejects(
		db.attach("x.pdf", new Blob(["%PDF-test"], { type: "application/pdf" })),
		/full/,
	);
	assert.equal(await db.bytes.count(), 0);
	await db.meta.put({ id: "confirmed", value: 1 });
	assert(await db.confirmed());
	await db.delete();
	const fresh = new Local("upgrade");
	assert.equal(await fresh.confirmed(), false);
	await fresh.delete();
});
test("failed uploads defer task links and allow unrelated preferences", async () => {
	const db = new Local("link-retry");
	const file = await db.attach(
		"plan.pdf",
		new Blob(["%PDF-1.7"], { type: "application/pdf" }),
	);
	const id = `task/${crypto.randomUUID()}`;
	await db.save(id, JSON.stringify({ files: [file] }));
	await db.save("week", "0");
	const received = [];
	const send = async (_, e) => {
		if (e) received.push(e.id);
		return {
			ack: e
				? { conflict: false, value: e.value, version: received.length }
				: null,
			changes: [],
		};
	};
	await assert.rejects(db.sync(send), /upload pending/);
	assert.deepEqual(received, ["week"]);
	const bytes = (await db.bytes.get(file)).blob;
	await db.sync(send, { put: async () => {}, get: async () => bytes });
	assert.deepEqual(received, ["week", file, id]);
	await db.delete();
});
