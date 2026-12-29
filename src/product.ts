import type { Row } from "./local";
export const states = ["To do", "In progress", "Completed"];
export const priorities = ["None", "Low", "Medium", "High", "Urgent"];
export const types = [
	"Binary",
	"Quantity",
	"Duration",
	"Count",
	"Weekly target",
];
export const repeats = [
	"Never",
	"Daily",
	"Weekly",
	"Monthly",
	"Yearly",
	"Weekdays",
	"Custom",
];
export const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const widgets = [
	"Schedule",
	"Tasks",
	"Priorities",
	"Habits",
	"Upcoming",
	"Projects",
	"Week",
	"Actions",
	"Goals",
	"Challenges",
	"Meals",
	"Money",
	"Bills",
	"Trips",
	"Birthdays",
	"Learning",
];
export type Kind = "task" | "project" | "event" | "habit" | "routine";
export type Item = {
	id: string;
	kind: Kind;
	title: string;
	notes: string;
	category: string;
	start: string;
	end: string;
	created: string;
	updated: string;
	status: string;
	priority: string;
	due: string;
	time: string;
	minutes: number;
	estimate: number;
	tags: string;
	project: string;
	house?: "" | "Chore" | "Maintenance";
	goal?: string;
	completedOn?: string;
	link: string;
	location: string;
	color: string;
	remind: string;
	repeat: string;
	interval: number;
	unit: string;
	days: number[];
	until: string;
	files: string[];
	steps: { id: string; title: string; done: boolean; date: string }[];
	metric: string;
	target: number;
	measure: string;
	rest: number[];
	members: string[];
	archived: boolean;
	occurrence?: string;
	/** The Google calendar this came from. Such items are view only. */
	google?: string;
	skip?: boolean;
};
export const day = (d: string) => new Date(`${d}T00:00:00Z`);
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const add = (d: string, n: number) =>
	iso(new Date(+day(d) + 86400000 * n));
export const diff = (a: string, b: string) => (+day(a) - +day(b)) / 86400000;
export const weekday = (d: string) => day(d).getUTCDay();
export const week = (d: string, w: number) =>
	add(d, -((weekday(d) - w + 7) % 7));
export const month = (d: string, n = 0) =>
	iso(new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1)));
export const dates = (a: string, b: string) =>
	Array.from({ length: diff(b, a) + 1 }, (_, i) => add(a, i));
export const pretty = (d: string) =>
	day(d).toLocaleDateString("en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	});
export const mins = (t: string) =>
	Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export const clock = (n: number) =>
	[Math.floor(n / 60) % 24, n % 60]
		.map((x) => String(x).padStart(2, "0"))
		.join(":");
export const key = (x: Item) => x.id + (x.occurrence ? `/${x.occurrence}` : "");
export const child = (prefix: string, x: Item, d: string) =>
	[prefix, x.id.split("/")[1], d].join("/");
export function fresh(kind: Kind, today: string): Item {
	const stamp = new Date().toISOString();
	return {
		kind,
		id: `${kind}/${crypto.randomUUID()}`,
		title: "",
		notes: "",
		category: "",
		created: stamp,
		updated: stamp,
		start: kind === "task" || kind === "routine" ? "" : today,
		end: "",
		status: kind === "project" ? "Active" : states[0],
		priority: "None",
		due: "",
		time: "",
		minutes: 60,
		estimate: 30,
		tags: "",
		project: "",
		link: "",
		location: "",
		color: "#ffb489",
		remind: "",
		repeat: "Never",
		interval: 1,
		unit: "Daily",
		days: [],
		until: "",
		files: [],
		steps: [],
		metric: "Binary",
		target: 1,
		measure: "",
		rest: [],
		members: [],
		archived: false,
	};
}
export const anchor = (x: Item) => x.start || x.due;
export function matches(x: Item, d: string) {
	const a = anchor(x);
	if (!a || d < a || (x.until && d > x.until)) return false;
	const n = diff(d, a),
		i = x.repeat === "Custom" ? x.interval : 1;
	switch (x.repeat === "Custom" ? x.unit : x.repeat) {
		case "Daily":
			return n % i === 0;
		case "Weekly":
			return n % (7 * i) === 0;
		case "Weekdays":
			return x.days.includes(weekday(d)) && Math.floor(n / 7) % i === 0;
		case "Monthly":
			return (
				a.slice(8) === d.slice(8) &&
				((+d.slice(0, 4) - +a.slice(0, 4)) * 12 +
					+d.slice(5, 7) -
					+a.slice(5, 7)) %
					i ===
					0
			);
		case "Yearly":
			return (
				a.slice(5) === d.slice(5) && (+d.slice(0, 4) - +a.slice(0, 4)) % i === 0
			);
		default:
			return !n;
	}
}
export type Values = Map<string, string>;
export function instance(x: Item, d: string, v: Values): Item {
	const n = diff(d, anchor(x));
	const shift = (s: string) => (s ? add(s.slice(0, 10), n) + s.slice(10) : "");
	return {
		...x,
		start: shift(x.start),
		due: shift(x.due),
		end: shift(x.end),
		remind: shift(x.remind),
		...JSON.parse(v.get(child("change", x, d)) || "{}"),
		occurrence: d,
	};
}
export function expand(items: Item[], a: string, b: string, v: Values) {
	return items.flatMap((x) => {
		if (x.repeat === "Never") return [x];
		const first = anchor(x);
		const from = Math.max(
			x.time ? Math.floor((mins(x.time) + x.minutes - 1) / 1440) : 0,
			x.end ? diff(x.end, first) : 0,
			x.due ? diff(x.due, first) : 0,
		);
		const to = Math.max(0, x.due ? diff(first, x.due) : 0);
		const days = new Set(
			dates(add(a, -from), add(b, to)).filter((d) => matches(x, d)),
		);
		for (const k of v.keys())
			if (k.startsWith(child("change", x, "")) && matches(x, k.slice(-10)))
				days.add(k.slice(-10));
		return Array.from(days, (d) => instance(x, d, v)).filter(
			(t) =>
				(!t.skip && [t.start, t.due, t.end].some((s) => s >= a && s <= b)) ||
				(!t.skip &&
					t.start <= a &&
					(t.end >= b ||
						(!!t.time &&
							!!t.start &&
							add(t.start, Math.floor((mins(t.time) + t.minutes - 1) / 1440)) >=
								a))) ||
				(!t.skip &&
					!t.start &&
					!t.due &&
					!!t.occurrence &&
					t.occurrence >= a &&
					t.occurrence <= b),
		);
	});
}
export function change(x: Item, base: Item, v: Values) {
	const id = child("change", x, x.occurrence || "");
	const patch = JSON.parse(v.get(id) || "{}");
	for (const k of Object.keys(x) as (keyof Item)[])
		if (k !== "occurrence" && JSON.stringify(x[k]) !== JSON.stringify(base[k]))
			patch[k] = x[k];
	return [id, JSON.stringify(patch)] as const;
}
export const done = (x: Item) => x.status === "Completed";
export const progress = (list: Item[]) =>
	list.length ? Math.round((100 * list.filter(done).length) / list.length) : 0;
export const onDate = (x: Item, d: string) => x.due === d || x.start === d;
/** Open past its start time plus estimate. Without a time, the whole scheduled
 * day counts. A deadline before today also counts. `now` is YYYY-MM-DDTHH:MM. */
export function overdue(x: Item, now: string) {
	const today = now.slice(0, 10);
	if (done(x)) return false;
	if (x.due && x.due < today) return true;
	if (!x.start) return false;
	if (!x.time) return x.start < today;
	const end = mins(x.time) + (x.estimate || 0);
	return `${add(x.start, Math.floor(end / 1440))}T${clock(end)}` <= now;
}
export function inView(x: Item, view: string, now: string) {
	const today = now.slice(0, 10);
	switch (view) {
		case "All":
			return true;
		case "Completed":
			return done(x);
		case "Inbox":
			return !done(x) && !x.start;
		case "Today":
			return !done(x) && onDate(x, today);
		case "Upcoming":
			return !done(x) && (x.start > today || x.due > today);
		case "Overdue":
			return overdue(x, now);
		default:
			return !done(x);
	}
}
/** One open row per repeating task: today's or the latest missed date if there
 * is one, otherwise the next date. With `past`, earlier dates stay listed too. */
export function nextOnly(list: Item[], today: string, past = false) {
	const date = (x: Item) => x.start || x.due || x.occurrence || "";
	const open = (x: Item) => !!x.occurrence && !done(x);
	const pick = new Map<string, Item>();
	for (const x of list) {
		if (!open(x)) continue;
		const best = pick.get(x.id);
		if (
			!best ||
			(date(x) <= today
				? date(best) > today || date(x) > date(best)
				: date(best) > today && date(x) < date(best))
		)
			pick.set(x.id, x);
	}
	return list.filter(
		(x) =>
			!open(x) || pick.get(x.id) === x || (past && date(x) <= today),
	);
}
/** Open tasks with a priority for the week starting at `from`: highest priority
 * first, then earliest date. The current week also keeps overdue and undated
 * ones. A repeating task done today stays away until its next date comes. */
export function topPriorities(tasks: Item[], from: string, now: string) {
	const today = now.slice(0, 10),
		to = add(from, 6),
		current = from <= today && today <= to;
	const rank = (x: Item) => priorities.indexOf(x.priority);
	const inWeek = (s: string) => s >= from && s <= to;
	const finished = new Set(
		tasks
			.filter((x) => x.occurrence && done(x) && x.completedOn === today)
			.map((x) => x.id),
	);
	const when = (x: Item) =>
		x.start && (!x.due || x.start <= x.due)
			? `${x.start}T${x.time || "24:00"}`
			: x.due || "z";
	return nextOnly(
		tasks.filter(
			(x) =>
				!done(x) &&
				rank(x) > 0 &&
				(inWeek(x.start) ||
					inWeek(x.due) ||
					(current && (overdue(x, now) || (!x.start && !x.due)))) &&
				!(finished.has(x.id) && anchor(x) > today),
		),
		today,
	)
		.sort((a, b) => rank(b) - rank(a) || when(a).localeCompare(when(b)))
		.slice(0, 5);
}
export function readItems(rows: Row[]) {
	return rows
		.filter(
			(r) => r.value && /^(event|task|project|habit|routine)\//.test(r.id),
		)
		.map((r) => ({ ...JSON.parse(r.value as string), id: r.id }) as Item);
}
