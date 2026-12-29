import "fake-indexeddb/auto";
import "tsx/esm";
import test from "node:test";
import assert from "node:assert/strict";
const { fresh, matches, expand, change, inView, nextOnly, progress, topPriorities } = await import(
	"../src/product.ts"
);
test("recurrence rules, invalid month days and intervals", () => {
	const t = { ...fresh("task", ""), start: "2024-01-31", repeat: "Monthly" };
	assert(!matches(t, "2024-02-29"));
	assert(matches(t, "2024-03-31"));
	assert(
		matches({ ...t, start: "2024-02-29", repeat: "Yearly" }, "2028-02-29"),
	);
	assert(matches({ ...t, repeat: "Weekly" }, "2024-02-07"));
	assert(matches({ ...t, repeat: "Weekdays", days: [4] }, "2024-02-01"));
	assert(!matches({ ...t, repeat: "Custom", interval: 3 }, "2024-02-02"));
	assert(matches({ ...t, repeat: "Custom", interval: 3 }, "2024-02-03"));
});
test("independent completion, shifted deadlines, project progress and views", () => {
	const x = {
		...fresh("task", ""),
		start: "2026-01-01",
		due: "2026-01-02",
		repeat: "Daily",
		until: "2026-01-02",
	};
	const v = new Map(),
		list = () => expand([x], "2026-01-01", "2026-01-10", v);
	const [a, b] = list();
	v.set(...change({ ...a, status: "Completed" }, a, v));
	assert.equal(b.due, "2026-01-03");
	assert.equal(progress(list()), 50);
	assert.equal(progress([]), 0);
	assert(inView(list()[0], "Completed", "2026-01-03"));
	assert(inView(b, "Today", "2026-01-03"));
	assert(inView(b, "Overdue", "2026-01-04"));
	assert(!inView(b, "Overdue", "2026-01-02"));
});
test("overdue is start time plus estimate, the scheduled day, or the deadline", () => {
	const task = (p) => ({ ...fresh("task", ""), start: "2026-12-29", ...p });
	const late = (p, now) => inView(task(p), "Overdue", now);
	const timed = { time: "21:00", estimate: 30, minutes: 60 };
	assert(!late(timed, "2026-12-29T21:29"));
	assert(late(timed, "2026-12-29T21:30"));
	assert(inView(task(timed), "Today", "2026-12-29T21:30"));
	assert(!late({ ...timed, status: "Completed" }, "2026-12-30T09:00"));
	const night = { time: "23:30", estimate: 60 };
	assert(!late(night, "2026-12-30T00:29"));
	assert(late(night, "2026-12-30T00:30"));
	assert(!late({}, "2026-12-29T23:59"));
	assert(late({}, "2026-12-30T00:00"));
	assert(!late({ start: "" }, "2026-12-30T00:00"));
	assert(!late({ start: "", due: "2026-12-29" }, "2026-12-29T23:59"));
	assert(late({ start: "", due: "2026-12-29" }, "2026-12-30T00:00"));
	const now = "2026-12-29T21:30";
	const daily = expand(
		[task({ ...timed, start: "2026-12-20", repeat: "Daily" })],
		"2026-12-20",
		"2027-01-05",
		new Map(),
	).filter((x) => inView(x, "Overdue", now));
	assert.deepEqual(
		nextOnly(daily, now.slice(0, 10)).map((x) => x.start),
		["2026-12-29"],
	);
});
test("owner feed and independent edits", async () => {
	const { fixture } = await import("./fixture.mjs");
	const { sql, transfer, uid } = await fixture();
	try {
		const x = { ...fresh("task", ""), title: "Draft" };
		const post = (v) =>
			transfer(0, {
				id: x.id,
				version: 0,
				key: crypto.randomUUID(),
				value: JSON.stringify(v),
			});
		await assert.rejects(post(x));
		await sql.exec(`set test.uid='${uid}'`);
		await assert.rejects(post({ ...x, title: " " }));
		assert.equal((await post(x)).ack.conflict, false);
		const { Local } = await import("../src/local.ts");
		const { child } = await import("../src/product.ts");
		const a = new Local("first"),
			b = new Local("second");
		const habit = {
			...fresh("habit", "2026-01-01"),
			title: "Read",
			days: [1, 2],
			rest: [6],
		};
		const id = child("log", habit, "2026-01-05");
		const entities = [
			habit,
			{
				...fresh("event", "2026-01-01"),
				title: "Visit",
				repeat: "Daily",
				link: x.id,
			},
			{
				...fresh("project", "2026-01-01"),
				title: "Plan",
				steps: [
					{ id: crypto.randomUUID(), title: "Go", date: "", done: false },
				],
			},
			{ ...fresh("routine", ""), title: "AM", members: [habit.id] },
		];
		for (const e of entities) await a.save(e.id, JSON.stringify(e));
		await a.save(id, "1.5");
		await a.save(
			child("change", entities[1], "2026-01-02"),
			JSON.stringify({ title: "Revised" }),
		);
		await a.save("dashboard", "Habits,Week,Actions");
		await a.sync(transfer);
		await b.sync(transfer);
		assert.equal((await b.rows.get(id)).value, "1.5");
		assert.equal((await b.rows.get("dashboard")).value, "Habits,Week,Actions");
		for (const e of entities)
			assert.equal((await b.rows.get(e.id)).value, JSON.stringify(e));
		await a.save(x.id, JSON.stringify({ ...x, notes: "From A" }));
		await b.save(x.id, JSON.stringify({ ...x, title: "From B" }));
		await a.sync(transfer);
		await b.sync(transfer);
		await a.sync(transfer);
		assert.equal(await b.clashes.count(), 0);
		const merged = JSON.parse((await a.rows.get(x.id)).value);
		assert.equal(merged.title, "From B");
		assert.equal(merged.notes, "From A");
		await a.save(x.id, null);
		await b.save(x.id, JSON.stringify({ ...merged, title: "Preserved" }));
		await a.sync(transfer);
		await b.sync(transfer);
		await b.resolve(await b.clashes.get(x.id), true);
		await b.sync(transfer);
		await a.sync(transfer);
		assert.equal((await a.rows.get(x.id)).value, null);
		assert(
			(await a.rows.toArray()).some(
				(r) =>
					r.id.startsWith("task/") &&
					r.value &&
					JSON.parse(r.value).title === "Preserved",
			),
		);
		a.close();
		b.close();
		const { merge } = await import("../src/merge.ts");
		const mix = (a, b) =>
			merge(
				x.id,
				JSON.stringify(x),
				JSON.stringify({ ...x, ...a }),
				JSON.stringify({ ...x, ...b }),
			);
		assert.equal(
			JSON.parse(mix({ title: "Local" }, { notes: "Remote" })).notes,
			"Remote",
		);
		assert.equal(mix({ title: "Local" }, { title: "Remote" }), undefined);
	} finally {
		await sql.close();
	}
});

test("streaks skip rests and open periods, weekly targets count once", async () => {
	const { stats, active, total } = await import("../src/stats.ts");
	const { child } = await import("../src/product.ts");
	const x = { ...fresh("habit", "2026-01-02"), rest: [0, 6] };
	const v = new Map(
		["02", "05"].map((s) => [child("log", x, `2026-01-${s}`), "1"]),
	);
	assert(!active(x, "2026-01-03"));
	const s = stats(x, "2026-01-06", 1, v);
	assert.equal(s.current, 2);
	assert.equal(s.all, "2/2 · 100%");
	assert.equal(stats(x, "2026-01-07", 1, v).current, 0);
	assert.equal(stats(x, "2026-01-07", 1, v).longest, 2);
	const y = { ...x, metric: "Weekly target", target: 2 };
	v.set(child("log", x, "2026-01-06"), "1");
	assert.equal(total(y, "2026-01-08", 1, v), 2);
	assert.equal(stats(y, "2026-01-08", 1, v).all, "1/2 · 50%");
	// Days outside the schedule count once they are checked: a rest day, and one before the start.
	const extra = new Map(
		["2025-12-31", "2026-01-02", "2026-01-03"].map((s) => [child("log", x, s), "1"]),
	);
	// 1 January was missed after that early check, so it breaks the streak.
	assert.equal(stats(x, "2026-01-04", 1, extra).current, 2);
	assert.equal(stats(x, "2026-01-04", 1, extra).all, "3/4 · 75%");
	assert.equal(total(y, "2026-01-03", 1, extra), 3);
});

test("gaps before the start date break a streak", async () => {
	const { stats } = await import("../src/stats.ts");
	const { child } = await import("../src/product.ts");
	const x = fresh("habit", "2026-12-30");
	const v = new Map(
		[16, 18, 19, 20, 23, 25, 27, 29, 30].map((d) => [child("log", x, `2026-12-${d}`), "1"]),
	);
	const s = stats(x, "2026-12-30", 1, v);
	assert.equal(s.current, 2);
	assert.equal(s.longest, 3);
	assert.equal(s.all, "9/15 · 60%");
});

test("overnight repeat is visible after its last start", () => {
	const x = {
		...fresh("event", "2026-01-01"),
		repeat: "Daily",
		time: "23:30",
		minutes: 60,
		until: "2026-01-01",
	};
	assert.equal(expand([x], "2026-01-02", "2026-01-02", new Map()).length, 1);
});
test("top priorities are this week's open tasks, by priority then date", () => {
	const now = "2026-12-30T12:00";
	const t = (title, p) => ({ ...fresh("task", ""), title, priority: "Medium", ...p });
	const names = (list, from = "2026-12-28") => topPriorities(list, from, now).map((x) => x.title);
	const list = [
		t("undated", {}),
		t("late", { start: "2026-12-20" }),
		t("thursday", { start: "2026-12-31", time: "22:00" }),
		t("thursday early", { start: "2026-12-31", time: "09:00" }),
		t("high", { start: "2027-01-03", priority: "High" }),
		t("january", { start: "2027-01-30", time: "22:00", priority: "High" }),
		t("checked", { start: "2026-12-30", priority: "Urgent", status: "Completed", completedOn: "2026-12-30" }),
		t("plain", { start: "2026-12-30", priority: "None" }),
	];
	assert.deepEqual(names(list), ["high", "late", "thursday early", "thursday", "undated"]);
	assert.deepEqual(names(list, "2027-01-25"), ["january"]);
	const daily = t("daily", { start: "2026-12-30", repeat: "Daily" });
	const v = new Map(),
		days = () => expand([daily], "2026-12-28", "2027-01-10", v);
	assert.deepEqual(names(days()), ["daily"]);
	const [first] = days();
	v.set(...change({ ...first, status: "Completed", completedOn: "2026-12-30" }, first, v));
	assert.deepEqual(names(days()), []);
});
