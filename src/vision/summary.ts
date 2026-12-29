import { learningSummary } from "../knowledge/model";
import { calendar } from "../life/calendar";
import { currency } from "../life/model";
import { ledger, fmt } from "../life/money";
import type { Context } from "../work";
import { all, challengeStats, ratings, score, type Doc } from "./model";
import { add, dates, done, expand, month, progress, week } from "../product";
import { begin, counts, amount, weekly, target } from "../stats";
export const prompts = [
	"Wins",
	"Difficulties",
	"Lessons",
	"Improvements",
	"What to stop",
	"Next priorities",
];
export type Period = Doc<"review">["period"];
export function range(period: Period, d: string, first: number) {
	const start =
		period === "Annual"
			? `${d.slice(0, 4)}-01-01`
			: period === "Weekly"
				? week(d, first)
				: month(d, period === "Quarterly" ? -((+d.slice(5, 7) - 1) % 3) : 0);
	const end =
		period === "Weekly"
			? add(start, 6)
			: add(
					month(
						start,
						period === "Monthly" ? 1 : period === "Quarterly" ? 3 : 12,
					),
					-1,
				);
	return { start, end };
}
export function summary(c: Context, start: string, end: string) {
	const within = (d?: string) => !!d && d >= start && d <= end;
	const through = c.today < end ? c.today : end;
	const span = dates(start, through);
	const tasks = expand(
		c.items.filter((t) => t.kind === "task"),
		start,
		end,
		c.values,
	);
	const completedCandidates = new Map(
		[...tasks, ...c.tasks].map((t) => [t.id + (t.occurrence || ""), t]),
	);
	const finished = Array.from(completedCandidates.values()).filter(
		(t) =>
			done(t) &&
			within(t.completedOn || t.due || t.start || t.updated.slice(0, 10)),
	);
	const unfinished = tasks.filter(
		(t) => !done(t) && (within(t.start) || within(t.due)),
	);
	const lines = [
		`Tasks · ${finished.length} completed, ${unfinished.length} unfinished`,
		...finished.map((t) => `Done · ${t.title}`),
		...unfinished.map((t) => `Open · ${t.title}`),
	];
	for (const h of c.habits) {
		const periods = new Set<string>(),
			from = begin(h, c.values);
		for (const d of span)
			if (counts(h, d, c.values, from)) periods.add(weekly(h) ? week(d, c.start) : d);
		let count = 0,
			met = 0;
		for (const d of periods) {
			if (!within(d)) continue;
			const value = weekly(h)
				? dates(d, add(d, 6))
						.filter((s) => s <= through)
						.reduce((n, s) => n + amount(h, s, c.values), 0)
				: amount(h, d, c.values);
			const hit = +value.toFixed(3) >= target(h);
			if (
				!hit &&
				(weekly(h) ? add(d, 6) : d) >= c.today &&
				(!h.end || h.end >= c.today)
			)
				continue;
			count++;
			if (hit) met++;
		}
		if (periods.size)
			lines.push(
				`Habit · ${h.title} · ${count ? `${met}/${count}${weekly(h) ? " weeks" : " days"}` : "No closed periods"}`,
			);
	}
	for (const g of all(c, "goal"))
		if (g.start <= end && (!g.completed || g.completed >= start)) {
			const changes = g.milestones.flatMap((m) =>
				m.history.filter(
					(stamp, i) =>
						i % 2 === 0 &&
						within(
							new Date(stamp).toLocaleDateString("sv-SE", { timeZone: c.zone }),
						),
				),
			);
			lines.push(
				`Goal · ${g.title} · ${score(g)}% · ${changes.length}${changes.length === 1 ? " milestone completion" : " milestone completions"}${within(g.completed) ? " · completed" : ""}`,
			);
		}
	for (const p of c.projects)
		if (p.start <= end && (!p.completedOn || p.completedOn >= start)) {
			const list = c.tasks.filter((t) => t.project === p.id);
			lines.push(
				`Project · ${p.title} · ${progress(list)}% · ${finished.filter((t) => t.project === p.id).length} tasks completed${within(p.completedOn) ? " · completed" : ""}`,
			);
		}
	for (const x of all(c, "challenge"))
		if (x.start <= end && x.end >= start) {
			const s = challengeStats(x, through, c.values);
			const n = s.count - challengeStats(x, add(start, -1), c.values).count;
			lines.push(
				`Challenge · ${x.title} · ${n}${n === 1 ? " day" : " days"} checked · ${s.progress}% overall`,
			);
		}
	for (const x of all(c, "bucket"))
		if (within(x.completed))
			lines.push(`Bucket list · ${x.title} · ${x.completed}`);
	const history = all(c, "rating"),
		before = ratings(history, add(start, -1)),
		after = ratings(history, through);
	for (const [id, r] of after)
		if (within(r.date)) {
			const old =
				before.get(id) ||
				history
					.filter((y) => y.area === id && within(y.date))
					.sort((a, b) => a.date.localeCompare(b.date))[0];
			lines.push(
				`Life Wheel · ${r.title} · ${old && old.id !== r.id ? `${old.score} → ` : ""}${r.score}/10`,
			);
		}
	const code = currency(c),
		data = ledger(c.life || [], code, start, end);
	if (data.entries.length)
		lines.push(
			`Money · income ${fmt(data.income, code)}, expenses ${fmt(data.expense, code)}, net ${fmt(data.net, code)}`,
		);
	const household = finished.filter((x) => x.house);
	if (household.length) lines.push(`Household · ${household.length} completed`);
	for (const x of c.life || [])
		if (
			x.kind === "trip" &&
			x.status !== "Cancelled" &&
			x.date <= end &&
			x.end >= start
		)
			lines.push(`Trip · ${x.title}`);
	for (const x of learningSummary(c.values, start, end).values())
		lines.push(`Learning · ${x.title} · ${x.progress}% · ${x.status}`);
	return { lines, unfinished };
}
export function agenda(
	c: Context,
	start: string,
	end: string,
	openPlan?: () => void,
) {
	const entries: { date: string; name: string; open: () => void }[] = [];
	function put(date: string, name: string, open: () => void) {
		if (date >= start && date <= end) entries.push({ date, name, open });
	}
	for (const t of expand(
		c.items.filter((t) => t.kind === "task" || t.kind === "event"),
		start,
		end,
		c.values,
	)) {
		if (t.kind === "event")
			put(t.start, `${c.time(t.time)} ${t.title}`, () => c.open(t));
		else if (!done(t))
			put(t.due || t.start, `Task · ${t.title}`, () => c.open(t));
	}
	for (const p of c.projects) {
		put(p.end, `Project · ${p.title}`, () => c.open(p));
		for (const m of p.steps) put(m.date, m.title, () => c.open(p));
	}
	for (const g of all(c, "goal")) {
		put(g.end, `Goal · ${g.title}`, () => c.edit(g));
		for (const m of g.milestones)
			put(m.due, `Milestone · ${m.title}`, () => c.edit(g));
	}
	for (const b of all(c, "bucket")) put(b.end, b.title, () => c.edit(b));
	for (const x of all(c, "challenge"))
		put(x.end, `Challenge · ${x.title}`, () => c.edit(x));
	for (const p of all(c, "plan"))
		for (const m of p.dates)
			put(m.date, `${m.type} · ${m.title}`, () => {
				if (openPlan) openPlan();
				else location.hash = "Your Year";
			});
	for (const { date, label, x } of calendar(c, start, end))
		put(date, label, () => c.lifeEdit(x));
	return entries.sort((a, b) => a.date.localeCompare(b.date));
}
