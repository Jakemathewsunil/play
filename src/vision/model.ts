import { add, dates, diff, type Values } from "../product";
import type { Context } from "../work";
export type Milestone = {
	id: string;
	title: string;
	notes: string;
	due: string;
	history: string[];
};
export type Marker = {
	id: string;
	title: string;
	date: string;
	type: "Important date" | "Milestone";
};
type Fields = {
	goal: {
		area: string;
		start: string;
		end: string;
		status: "Active" | "On hold" | "Completed" | "Archived";
		completed: string;
		manual: number;
		milestones: Milestone[];
	};
	challenge: {
		start: string;
		end: string;
		status: "Active" | "Paused" | "Completed" | "Archived";
	};
	area: { rank: number; archived: boolean };
	rating: {
		area: string;
		date: string;
		goal: string;
		score: number;
		importance: number;
	};
	board: {
		layout: "Free" | "Grid";
		scope: "General" | "Annual" | "Category";
		year: number;
		area: string;
		archived: boolean;
		color: string;
	};
	tile: {
		board: string;
		format: "Quote" | "Affirmation" | "Text" | "Image";
		file: string;
		goal: string;
		x: number;
		y: number;
		w: number;
		h: number;
		layer: number;
		color: string;
	};
	bucket: {
		area: string;
		cover: string;
		priority: "None" | "Low" | "Medium" | "High" | "Urgent";
		end: string;
		cost: string;
		currency: string;
		status: "Planned" | "Completed" | "Archived";
		completed: string;
		memories: string;
		photos: string[];
		goal: string;
	};
	plan: {
		year: number;
		goals: string[];
		quarters: string[];
		dates: Marker[];
		achievements: string;
	};
	review: {
		start: string;
		end: string;
		period: "Weekly" | "Monthly" | "Quarterly" | "Annual";
		answers: string[];
		snapshot: string[];
	};
};
export type Kind = keyof Fields;
export type Doc<K extends Kind = Kind> = {
	[P in K]: {
		kind: P;
		id: string;
		title: string;
		notes: string;
		created: string;
		updated: string;
	} & Fields[P];
}[K];
export function make<K extends Kind>(
	kind: K,
	d: string,
	p: Partial<Doc<K>> = {},
): Doc<K> {
	const year = +d.slice(0, 4),
		stamp = new Date().toISOString();
	const seeds: Fields = {
		goal: {
			area: "",
			start: d,
			end: "",
			status: "Active",
			completed: "",
			manual: 0,
			milestones: [],
		},
		challenge: { start: d, end: add(d, 29), status: "Active" },
		area: { rank: 0, archived: false },
		rating: { area: "", date: d, score: 5, importance: 5, goal: "" },
		board: {
			layout: "Free",
			scope: "General",
			year,
			area: "",
			archived: false,
			color: "#252729",
		},
		tile: {
			board: "",
			format: "Text",
			file: "",
			goal: "",
			x: 5,
			y: 5,
			w: 40,
			h: 30,
			layer: 1,
			color: "#3e3938",
		},
		bucket: {
			area: "",
			cover: "",
			priority: "None",
			end: "",
			cost: "",
			currency: "INR",
			status: "Planned",
			completed: "",
			memories: "",
			photos: [],
			goal: "",
		},
		plan: {
			year,
			goals: [],
			quarters: ["", "", "", ""],
			dates: [],
			achievements: "",
		},
		review: { start: d, end: d, period: "Weekly", answers: [], snapshot: [] },
	};
	return {
		id: `${kind}/${crypto.randomUUID()}`,
		kind,
		title: "",
		notes: "",
		created: stamp,
		updated: stamp,
		...seeds[kind],
		...p,
	} as Doc<K>;
}
export function documents(v: Values) {
	const result: Doc[] = [];
	for (const [id, s] of v)
		if (
			/^(goal|challenge|area|rating|board|tile|bucket|plan|review)\//.test(id)
		)
			result.push({ ...JSON.parse(s), id });
	return result;
}
export function all<K extends Kind>(c: Pick<Context, "docs">, kind: K) {
	return c.docs.filter((t) => t.kind === kind) as unknown as Doc<K>[];
}
export async function persist(c: Context, x: Doc, remove = false) {
	const value = remove
		? null
		: JSON.stringify({ ...x, updated: new Date().toISOString() });
	if (new Blob([JSON.stringify(value)]).size > 245000)
		throw Error("Shorten the text or split this record.");
	const { db, values } = c;
	await db.transaction("rw", db.rows, db.queue, async () => {
		if ((await db.rows.get(x.id))?.value !== values.get(x.id))
			throw Error("Changed elsewhere. Reopen before saving.");
		await db.save(x.id, value);
	});
}
export const hit = (m: Milestone) => m.history.length % 2 === 1;
export const percent = (a: number, b: number) =>
	b ? Math.round((a * 100) / b) : 0;
export const score = (x: Doc<"goal">) =>
	x.milestones.length
		? percent(x.milestones.filter(hit).length, x.milestones.length)
		: x.manual;
export const checkKey = (x: Doc<"challenge">, d: string) =>
	`check/${x.id.split("/")[1]}/${d}`;
export function challengeStats(x: Doc<"challenge">, today: string, v: Values) {
	const days = diff(x.end, x.start) + 1;
	let count = 0,
		current = 0,
		longest = 0;
	for (const d of dates(x.start, today < x.end ? today : x.end)) {
		if (v.get(checkKey(x, d)) === "1") {
			count++;
			current++;
			longest = Math.max(longest, current);
		} else if (d !== today) current = 0;
	}
	return {
		count,
		current,
		longest,
		days,
		remaining: days - count,
		progress: percent(count, days),
	};
}
export function ratings(list: Doc<"rating">[], through: string) {
	const map = new Map<string, Doc<"rating">>();
	for (const r of list)
		if (r.date <= through && r.date >= (map.get(r.area)?.date || ""))
			map.set(r.area, r);
	return map;
}
