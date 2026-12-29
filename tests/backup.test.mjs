import "tsx/esm";
import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";
const { Local } = await import("../src/local.ts");
const { createBackup, openBackup, planRestore, restoreBackup } = await import(
	"../src/backup.ts"
);
const { pack } = await import("../src/zip.ts");
const { fresh, nextOnly } = await import("../src/product.ts");
const { make } = await import("../src/vision/model.ts");
const { make: life } = await import("../src/life/model.ts");
const { payment } = await import("../src/life/money.ts");
const { newPage, store, pages } = await import("../src/knowledge/model.ts");
const d = "2026-03-11";
const put = async (db, x) => (await db.save(x.id, JSON.stringify(x)), x);
const read = async (db) =>
	Object.fromEntries(
		(await db.rows.toArray()).filter((r) => r.value).map((r) => [r.id, r.value]),
	);
// A cloud with the real database rules and an in-memory file store.
async function cloud() {
	const { sql, transfer, uid } = await fixture();
	await sql.exec(`set test.uid='${uid}'`);
	const blobs = new Map();
	return {
		sql,
		transfer,
		objects: {
			put: async (id, blob) => {
				blobs.set(id, blob);
				await sql.exec(
					`reset role; insert into storage.objects values('play','${uid}/${id}'); set role authenticated`,
				);
			},
			get: async (id) => {
				if (!blobs.has(id)) throw Error("Not found");
				return blobs.get(id);
			},
			remove: async (id) => blobs.delete(id),
		},
	};
}
async function fill(db) {
	const file = await db.attach(
		"beach: day.pdf",
		new Blob(["%PDF-1.7 beach"], { type: "application/pdf" }),
	);
	const category = `category/${crypto.randomUUID()}`;
	await db.save(category, "Study");
	await db.save("week", "0");
	await db.save("recent", "Home");
	await db.save("nav/Tasks", "pinned");
	const project = await put(db, { ...fresh("project", d), title: "Studio" });
	const task = await put(db, {
		...fresh("task", d),
		title: "Paint é 🎨",
		project: project.id,
		category,
		files: [file],
		start: d,
		repeat: "Weekly",
	});
	await db.save(
		`change/${task.id.slice(5)}/${d}`,
		JSON.stringify({ status: "Completed" }),
	);
	const challenge = await put(
		db,
		make("challenge", d, { title: "Read" }),
	);
	await db.save(`check/${challenge.id.slice(10)}/${d}`, "1");
	const bill = await put(
		db,
		life("bill", d, { title: "Rent", amount: "100", currency: "INR" }),
	);
	await put(db, payment(bill, d, d));
	const values = async () => new Map(Object.entries(await read(db)));
	const c = async () => ({ db, today: d, values: await values() });
	const parent = await store(await c(), { ...newPage(d), title: "Parent" });
	const child = await store(await c(), {
		...newPage(d, parent.id),
		title: "Child",
		files: [file],
	});
	return { file, project, task, parent, child, category, c };
}
test("a backup restores everything to an empty account", async () => {
	const db = new Local("full"),
		empty = new Local("empty"),
		one = await cloud(),
		two = await cloud();
	try {
		const { file } = await fill(db);
		await db.sync(one.transfer, one.objects);
		// Force the photo to come from the cloud.
		await db.bytes.clear();
		const made = await createBackup(db, one.objects);
		assert.equal(made.files, 1);
		assert.deepEqual(made.missed, []);
		const backup = await openBackup(made.blob);
		assert.equal(await restoreBackup(empty, backup, false) > 10, true);
		await empty.sync(two.transfer, two.objects);
		assert.equal(await empty.pending(), 0);
		assert.equal(await empty.clashes.count(), 0);
		const expected = await read(db);
		delete expected.recent;
		assert.deepEqual(await read(empty), expected);
		assert.equal(
			await (await two.objects.get(file)).text(),
			await (await one.objects.get(file)).text(),
		);
		const again = planRestore(backup, await empty.rows.toArray());
		assert.deepEqual([again.missing, again.changed, again.links], [[], [], []]);
	} finally {
		await db.delete();
		await empty.delete();
		await one.sql.close();
		await two.sql.close();
	}
});
test("deleted records come back once, linked, and newer work is kept", async () => {
	const db = new Local("undo"),
		server = await cloud();
	try {
		const { file, project, task, category, parent, child, c } = await fill(db);
		await db.sync(server.transfer, server.objects);
		const { blob } = await createBackup(db, server.objects);
		const backup = await openBackup(blob);
		for (const id of [project.id, task.id, category, file])
			await db.save(id, null);
		await store(await c(), { ...child, deleted: true });
		await store(await c(), { ...parent, deleted: true });
		const extra = await put(db, {
			...fresh("task", d),
			title: "New",
			project: project.id,
		});
		await db.save("week", "1");
		await db.sync(server.transfer, server.objects);
		await restoreBackup(db, backup, false);
		await db.sync(server.transfer, server.objects);
		assert.equal(await db.clashes.count(), 0);
		const now = await read(db);
		const find = (kind, title) =>
			Object.entries(now)
				.filter(([id]) => id.startsWith(`${kind}/`))
				.map(([, v]) => JSON.parse(v))
				.filter((x) => x.title === title);
		assert.equal(now.week, "1");
		const [studio] = find("project", "Studio"),
			[paint] = find("task", "Paint é 🎨");
		assert.notEqual(paint.id, task.id);
		assert.equal(paint.project, studio.id);
		assert.equal(now[paint.category], "Study");
		assert.ok(now[paint.files[0]]);
		assert.ok(now[`change/${paint.id.slice(5)}/${d}`]);
		assert.equal(JSON.parse(now[extra.id]).project, studio.id);
		const tree = pages(new Map(Object.entries(now)));
		assert.equal(tree.length, 2);
		assert.ok(tree.every((p) => !p.deleted));
		assert.equal(tree.find((p) => p.title === "Child").parent, parent.id);
		assert.equal(planRestore(backup, await db.rows.toArray()).missing.length, 0);
		await restoreBackup(db, backup, true);
		await db.sync(server.transfer, server.objects);
		assert.equal(await db.clashes.count(), 0);
		assert.equal((await db.rows.get("week")).value, "0");
		assert.ok((await db.rows.get(extra.id)).value);
		assert.equal(
			(await db.rows.toArray()).filter((r) => r.value && r.id.startsWith("task/"))
				.length,
			2,
		);
	} finally {
		await db.delete();
		await server.sql.close();
	}
});
test("pages deleted before the backup restore without conflicts", async () => {
	const db = new Local("trash"),
		empty = new Local("trash2"),
		server = await cloud();
	try {
		const { parent, child, c } = await fill(db);
		await store(await c(), { ...child, deleted: true });
		await store(await c(), { ...parent, deleted: true });
		const backup = await openBackup((await createBackup(db)).blob);
		await restoreBackup(empty, backup, false);
		await empty.sync(server.transfer, server.objects);
		assert.equal(await empty.clashes.count(), 0);
		assert.equal(await empty.pending(), 0);
	} finally {
		await db.delete();
		await empty.delete();
		await server.sql.close();
	}
});
test("damaged, foreign and incomplete files are refused or reported", async () => {
	const db = new Local("bad");
	try {
		const { file } = await fill(db);
		const { blob } = await createBackup(db);
		const complete = /complete Play backup/;
		await assert.rejects(openBackup(new Blob(["hello"])), complete);
		await assert.rejects(openBackup(blob.slice(0, blob.size - 40)), complete);
		const bytes = new Uint8Array(await blob.arrayBuffer());
		bytes[200] ^= 1;
		await assert.rejects(openBackup(new Blob([bytes])), complete);
		for (const rows of [{ "hack/1": "x" }, { week: 1 }, { [`task/${crypto.randomUUID()}`]: "{}" }])
			await assert.rejects(
				openBackup(
					await pack([
						{
							name: "play.json",
							blob: new Blob([
								JSON.stringify({ app: "Play", format: 1, created: d, files: {}, rows }),
							]),
						},
					]),
				),
				complete,
			);
		const odd = `task/${crypto.randomUUID()}`;
		const mended = await openBackup(
			await pack([
				{
					name: "play.json",
					blob: new Blob([
						JSON.stringify({ app: "Play", format: 1, created: d, files: {}, rows: { [odd]: '{"id":"x"}' } }),
					]),
				},
			]),
		);
		assert.equal(JSON.parse(mended.rows.get(odd)).id, odd);
		await db.bytes.delete(file);
		const partial = await createBackup(db);
		assert.equal(partial.missed.length, 1);
		assert.equal((await openBackup(partial.blob)).absent, 1);
		// A failure part way leaves everything as it was.
		const other = new Local("half");
		other.queue.hook("creating", () => {
			throw Error("full");
		});
		await assert.rejects(restoreBackup(other, await openBackup(blob), false), /full/);
		assert.equal(await other.rows.count(), 0);
		assert.equal(await other.bytes.count(), 0);
		await other.delete();
	} finally {
		await db.delete();
	}
});
test("repeating tasks list one open date each", () => {
	const at = (start, status = "To do") => ({ id: "a", start, status, occurrence: start });
	const once = { id: "b", start: "2026-04-01", status: "To do" };
	const starts = (list, past) => nextOnly(list, d, past).map((x) => x.start);
	assert.deepEqual(starts([at("2026-03-12"), at("2026-03-19"), once]), ["2026-03-12", "2026-04-01"]);
	assert.deepEqual(starts([at("2026-02-25"), at("2026-03-04"), at("2026-03-18")]), ["2026-03-04"]);
	assert.deepEqual(starts([at("2026-03-04"), at(d), at("2026-03-18")]), [d]);
	assert.deepEqual(
		starts([at("2026-02-25", "Completed"), at("2026-03-04"), at(d), at("2026-03-18")], true),
		["2026-02-25", "2026-03-04", d],
	);
});
