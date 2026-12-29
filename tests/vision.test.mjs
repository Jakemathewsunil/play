import "tsx/esm";
import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
const { make, score, hit, checkKey, challengeStats, ratings } = await import(
	"../src/vision/model.ts"
);
const d = "2026-01-01";
test("manual goal percentage yields to milestone history", () => {
	const g = make("goal", d, { manual: 78 });
	assert.equal(score(g), 78);
	g.milestones = [{ history: [d] }, { history: [] }];
	assert.equal(score(g), 50);
	g.milestones[0].history.push(d);
	assert(!hit(g.milestones[0]));
	assert.equal(score(g), 0);
});
test("challenge streak excludes open day and breaks on missed day", () => {
	const x = make("challenge", d, { end: "2026-01-05" });
	const v = new Map([
		[checkKey(x, d), "1"],
		[checkKey(x, "2026-01-02"), "1"],
	]);
	assert.equal(challengeStats(x, "2026-01-03", v).current, 2);
	assert.deepEqual(challengeStats(x, "2026-01-04", v), {
		current: 0,
		longest: 2,
		count: 2,
		remaining: 3,
		days: 5,
		progress: 40,
	});
});
test("wheel uses latest rating through selected date", () => {
	const list = [
		make("rating", d, { area: "x", score: 2 }),
		make("rating", d, { area: "x", score: 9, date: "2026-02-01" }),
	];
	assert.equal(ratings(list, "2026-01-31").get("x").score, 2);
	assert.equal(ratings(list, "2026-02-28").get("x").score, 9);
});
test("all vision records round trip through the private migration", async () => {
	const { fixture } = await import("./fixture.mjs");
	const { sql, uid, transfer } = await fixture();
	const { Local } = await import("../src/local.ts");
	const a = new Local("v-a"),
		b = new Local("v-b");
	try {
		const area = make("area", d, { title: "Travel" }),
			board = make("board", d, { title: "Ideas" }),
			goal = make("goal", d, {
				title: "Learn",
				area: area.id,
				milestones: [
					{
						id: crypto.randomUUID(),
						title: "Read",
						notes: "",
						due: "",
						history: [new Date().toISOString()],
					},
				],
			});
		const data = [
			area,
			board,
			goal,
			make("rating", d, { title: "Travel", area: area.id }),
			make("tile", d, { title: "Go", board: board.id }),
			make("challenge", d, { title: "Walk" }),
			make("bucket", d, { title: "Lisbon", cost: "100.05" }),
			make("plan", d, { title: "2026", goals: [goal.id] }),
			make("review", d, {
				title: "January",
				answers: ["My record"],
				snapshot: ["3 tasks"],
			}),
			// The Home picture (src/vision/picture.tsx): its board never exists.
			make("tile", d, {
				id: "tile/00000000-0000-4000-8000-000000000001",
				board: "board/00000000-0000-4000-8000-000000000001",
				title: "Vision board",
				format: "Image",
				file: `file/${crypto.randomUUID()}`,
				w: 25,
				h: 100,
			}),
			make("tile", d, {
				board: "board/00000000-0000-4000-8000-000000000001",
				title: "Vision board",
				format: "Text",
				file: "",
			}),
		];
		for (const x of data) await a.save(x.id, JSON.stringify(x));
		await a.save(checkKey(data[5], d), "1");
		await a.save("recent", "Weekly Reset,Life Wheel,Vision Board");
		await assert.rejects(a.sync(transfer));
		await sql.exec(`set test.uid='${uid}'`);
		for (const bad of [
			{ ...data[3], importance: 11 },
			{ ...goal, area: board.id },
			{ ...data[6], cost: "-2" },
		])
			await assert.rejects(
				transfer(0, {
					id: bad.id,
					key: crypto.randomUUID(),
					value: JSON.stringify(bad),
					version: 0,
				}),
			);
		await a.sync(transfer);
		await b.sync(transfer);
		assert.deepEqual(await a.rows.toArray(), await b.rows.toArray());
	} finally {
		a.close();
		b.close();
		await sql.close();
	}
});

test("week and year boundaries, historical snapshots and source totals", async () => {
	const { range, summary } = await import("../src/vision/summary.ts");
	const { fresh } = await import("../src/product.ts");
	assert.deepEqual(range("Weekly", d, 1), {
		start: "2025-12-29",
		end: "2026-01-04",
	});
	assert.equal(range("Quarterly", "2024-02-29", 1).end, "2024-03-31");
	assert.equal(range("Monthly", "2024-02-01", 1).end, "2024-02-29");
	const t = { ...fresh("task", d), title: "Start", due: d },
		g = make("goal", d, { manual: 26, title: "Study" });
	const c = {
		today: d,
		items: [t],
		docs: [g],
		values: new Map(),
		habits: [],
		projects: [],
		tasks: [t],
		start: 1,
	};
	const saved = summary(c, d, "2026-12-31").lines;
	assert.match(saved[0], /1 unfinished/);
	t.completedOn = d;
	t.status = "Completed";
	g.manual = 45;
	assert.match(summary(c, d, "2026-12-31").lines[0], /1 completed/);
	assert.match(saved.at(-1), /26%/);
});
