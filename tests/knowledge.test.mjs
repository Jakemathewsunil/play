import "tsx/esm";
import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";
const { Local } = await import("../src/local.ts");
const {
	newSkill,
	newPage,
	historyOf,
	store,
	learningSummary,
	validParent,
	search,
	pages,
} = await import("../src/knowledge/model.ts");
const d = "2026-03-11";
const ctx = async (db, today = d) => ({
	today,
	db,
	values: new Map(
		(await db.rows.toArray())
			.filter((r) => r.value)
			.map((r) => [r.id, r.value]),
	),
});
test("skills keep progress and period history through completion and archiving", async () => {
	const db = new Local("learn");
	try {
		const c = await ctx(db);
		const skill = {
			...newSkill(d),
			title: "French",
			target: "B2",
			progress: 30,
		};
		await assert.rejects(store(c, { ...skill, progress: 101 }));
		await store(c, skill);
		await assert.rejects(store(c, skill), /Changed/);
		const next = await store(await ctx(db, "2026-04-12"), {
			...skill,
			status: "Completed",
		});
		assert.equal(next.progress, 100);
		await store(await ctx(db, "2026-04-13"), { ...next, status: "Archived" });
		const { values } = await ctx(db);
		assert.equal(historyOf(values, skill.id).length, 3);
		assert.equal(learningSummary(values, d, d).get(skill.id).progress, 30);
		const { summary } = await import("../src/vision/summary.ts");
		const context = {
			values,
			today: "2026-04-15",
			items: [],
			tasks: [],
			projects: [],
			habits: [],
			docs: [],
			start: 1,
			life: [],
		};
		assert(
			summary(context, "2026-03-09", "2026-03-15").lines.includes(
				"Learning · French · 30% · Active",
			),
		);
		assert(
			summary(context, "2026-01-01", "2026-12-31").lines.includes(
				"Learning · French · 100% · Archived",
			),
		);
		assert.equal(
			learningSummary(values, d, "2026-04-12").get(skill.id).status,
			"Completed",
		);
	} finally {
		db.close();
	}
});
test("page edits, revisions, moves, cycle and deletion protection", async () => {
	const db = new Local("library");
	try {
		const a = { ...newPage(d), title: "Guide" },
			b = {
				...newPage(d, a.id),
				title: "Child",
				tags: "tools",
				body: "Fine detail",
			};
		await store(await ctx(db), a);
		await store(await ctx(db), b);
		const c = await ctx(db);
		assert(!validParent(pages(c.values), a.id, b.id));
		await assert.rejects(store(c, { ...a, parent: b.id }));
		await assert.rejects(store(c, { ...a, deleted: true }));
		await store(c, { ...b, title: "Moved", parent: "" });
		const values = (await ctx(db)).values;
		assert.equal(search(pages(values), "DETAIL tools moved")[0].id, b.id);
		const original = historyOf(values, b.id).find(
			(x) => x.record.title === "Child",
		);
		await store(await ctx(db), original.record);
		assert.equal(historyOf((await ctx(db)).values, b.id).length, 3);
	} finally {
		db.close();
	}
});
test("SQL owner checks, two replicas, immutable history and concurrent cycle protection", async () => {
	const { sql, transfer, uid } = await fixture();
	const db = new Local("knowledge-a"),
		other = new Local("knowledge-b");
	try {
		const a = { ...newPage(d), title: "Root" },
			b = { ...newPage(d, a.id), title: "Leaf" };
		const skill = { ...newSkill(d), title: "Watercolour", links: [b.id] };
		for (const x of [a, b, skill]) await store(await ctx(db), x);
		await assert.rejects(db.sync(transfer));
		await sql.exec(`set test.uid='${uid}'`);
		await db.save("dashboard", "Schedule,Learning");
		await db.save("recent", "Knowledge Base,Learning");
		await db.sync(transfer);
		await other.sync(transfer);
		const { values } = await ctx(other);
		assert.equal(values.get("dashboard"), "Schedule,Learning");
		assert.equal(historyOf(values, skill.id)[0].record.links[0], b.id);
		const send = async (x) =>
			transfer(0, {
				id: x.id,
				value: JSON.stringify(x),
				version: (await other.rows.get(x.id)).version,
				key: crypto.randomUUID(),
			});
		await assert.rejects(send({ ...skill, progress: -1 }));
		assert((await send({ ...a, parent: b.id })).ack.conflict);
		assert((await send({ ...a, deleted: true })).ack.conflict);
		const rev = historyOf(values, a.id)[0];
		assert(
			(await send({ ...rev, record: { ...rev.record, title: "Overwritten" } }))
				.ack.conflict,
		);
	} finally {
		db.close();
		other.close();
		await sql.close();
	}
});
