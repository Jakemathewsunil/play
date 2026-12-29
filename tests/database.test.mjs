import "fake-indexeddb/auto";
import "tsx/esm";
import { fixture } from "./fixture.mjs";

import assert from "node:assert/strict";
import test from "node:test";
const { Local } = await import("../src/local.ts");
test("Postgres migration, authorization, two replicas, replay and conflicts", async () => {
	const { uid, other, sql, transfer } = await fixture();
	await assert.rejects(transfer(0, null), /Private workspace/);
	await assert.rejects(
		sql.exec(`insert into storage.objects values('play','${other}/a')`),
		/security/,
	);
	await sql.exec(
		`set test.uid='${uid}';insert into storage.objects values('play','${uid}/file/${other}')`,
	);
	await assert.rejects(
		transfer(0, {
			id: "week",
			key: crypto.randomUUID(),
			version: 0,
			value: "9",
		}),
		/Invalid preference/,
	);
	const a = new Local("A"),
		b = new Local("B");
	const id = `category/${crypto.randomUUID()}`;
	await a.save(id, "Music");
	await assert.rejects(
		a.sync(async (c, m) => {
			await transfer(c, m);
			throw Error("lost ack");
		}),
		/lost ack/,
	);
	await a.sync(transfer);
	await b.sync(transfer);
	assert.equal((await b.rows.get(id)).value, "Music");
	await a.save(id, "Concerts");
	await b.save(id, "Albums");
	await b.save("week", "0");
	await a.sync(transfer);
	await b.sync(transfer);
	assert.equal((await b.clashes.get(id)).value, "Concerts");
	assert.equal((await b.rows.get(id)).value, "Albums");
	await b.resolve(await b.clashes.get(id), true);
	await b.sync(transfer);
	await a.sync(transfer);
	assert.equal((await a.rows.get(id)).value, "Albums");
	assert.equal((await a.rows.get("week")).value, "0");
	await b.save(id, null);
	await b.sync(transfer);
	await a.sync(transfer);
	assert.equal((await a.rows.get(id)).value, null);
	await a.save("currency", "EUR");
	await a.save("nav/Storage", "pinned");
	await a.save(
		"order",
		"Categories,Calendar,Storage,Account,Synchronization,Personalization",
	);
	const blob = new Blob(["%PDF-1.7 sample"], { type: "application/pdf" });
	const file = await a.attach("test.pdf", blob);
	const objects = {
		async put(key) {
			await sql.exec(
				`insert into storage.objects values('play','${uid}/${key}')`,
			);
		},
		async get() {
			return blob;
		},
		async remove(key) {
			await sql.exec(`delete from storage.objects where name='${uid}/${key}'`);
		},
	};
	await assert.rejects(
		a.sync(transfer, {
			...objects,
			put: async () => {
				throw Error("offline");
			},
		}),
		/upload pending/,
	);
	assert.equal(await a.pending(), 1);
	await a.sync(transfer, objects);
	await b.sync(transfer, objects);
	assert.equal((await b.rows.get("currency")).value, "EUR");
	assert.equal((await b.rows.get("nav/Storage")).value, "pinned");
	const record = await b.rows.get(file);
	await assert.rejects(
		b.download(record, { ...objects, get: async () => new Blob(["bad"]) }),
		/integrity/,
	);
	assert.equal(
		await (await b.download(record, objects)).text(),
		await blob.text(),
	);
	await b.save(file, null);
	await assert.rejects(
		b.sync(transfer, {
			...objects,
			remove: async () => {
				throw Error("interrupt");
			},
		}),
		/interrupt/,
	);
	assert.equal(await b.pending(), 1);
	await b.sync(transfer, objects);
	await a.sync(transfer, objects);
	assert.equal(await a.bytes.count(), 0);
	assert.equal(await b.pending(), 0);
	assert.equal(
		(
			await sql.query("select * from storage.objects where name=$1", [
				`${uid}/${file}`,
			])
		).rows.length,
		0,
	);
	await sql.exec(`set test.uid='${other}'`);
	assert.equal(
		(await sql.query("select * from storage.objects")).rows.length,
		0,
	);
	await assert.rejects(
		sql.exec("select * from play_private.preferences"),
		/permission denied/,
	);
	await sql.close();
});
