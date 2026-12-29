import type { Context } from "../work";
import type { Values } from "../product";
type Base = {
	id: string;
	title: string;
	category: string;
	created: string;
	updated: string;
	date: string;
};
export type Skill = Base & {
	kind: "skill";
	description: string;
	start: string;
	target: string;
	status: "Active" | "Completed" | "Archived";
	progress: number;
	links: string[];
};
export type Page = Base & {
	kind: "page";
	parent: string;
	body: string;
	tags: string;
	files: string[];
	deleted: boolean;
};
export type Entry = Skill | Page;
export type Snapshot = {
	id: string;
	source: string;
	date: string;
	at: string;
	record: Entry;
};
function base(kind: string, date: string) {
	const now = new Date().toISOString();
	return {
		id: `${kind}/${crypto.randomUUID()}`,
		title: "",
		category: "",
		created: now,
		updated: now,
		date,
	};
}
export const newSkill = (d: string): Skill => ({
	...base("skill", d),
	kind: "skill",
	start: d,
	target: "",
	description: "",
	status: "Active",
	progress: 0,
	links: [],
});
export const newPage = (d: string, parent = ""): Page => ({
	...base("page", d),
	kind: "page",
	tags: "",
	parent,
	body: "",
	files: [],
	deleted: false,
});
function list<T>(v: Values, prefix: string) {
	const out: T[] = [];
	for (const [id, value] of v)
		if (id.startsWith(`${prefix}/`)) out.push(JSON.parse(value));
	return out;
}
export const skills = (v: Values) => list<Skill>(v, "skill");
export const pages = (v: Values) => list<Page>(v, "page");
export const historyOf = (v: Values, id: string) =>
	list<Snapshot>(v, id.startsWith("page/") ? "revision" : "skillLog")
		.filter((t) => t.source === id)
		.sort((a, b) => b.at.localeCompare(a.at));
export function learningSummary(v: Values, a: string, b: string) {
	return list<Snapshot>(v, "skillLog")
		.filter((x) => x.date >= a && x.date <= b)
		.sort((x, y) => x.at.localeCompare(y.at))
		.reduce((map, x) => {
			if (x.record.kind === "skill") map.set(x.source, x.record);
			return map;
		}, new Map<string, Skill>());
}
export function validParent(all: Page[], id: string, parent: string) {
	const visited = new Set([id]);
	const index = new Map(all.map((x) => [x.id, x]));
	while (parent) {
		const t = index.get(parent);
		if (visited.has(parent) || !t || t.deleted) return false;
		visited.add(parent);
		parent = t.parent;
	}
	return true;
}
export function search(all: Page[], term: string) {
	const words = term.trim().toLowerCase().split(/\s+/);
	return all.filter((t) => {
		const text = [t.title, t.category, t.tags, t.body].join(" ").toLowerCase();
		return words.every((w) => text.includes(w));
	});
}
export function address(id: string) {
	return `#${id.startsWith("page/") ? "Knowledge%20Base" : "Learning"}/${id}`;
}
export async function store(
	c: Pick<Context, "db" | "today" | "values">,
	draft: Entry,
) {
	const { db, values, today } = c;
	const x = {
		...draft,
		title: draft.title.trim(),
		date: today,
		updated: new Date().toISOString(),
	};
	if (!x.title) throw Error("Enter a title.");
	if (x.kind === "skill") {
		if (!Number.isInteger(x.progress) || x.progress < 0 || x.progress > 100)
			throw Error("Use a percentage from 0 to 100.");
		if (x.status === "Completed") x.progress = 100;
	}
	const record = JSON.stringify(x);
	const snapshot: Snapshot = {
		id: (x.kind === "skill" ? "skillLog/" : "revision/") + crypto.randomUUID(),
		source: x.id,
		date: today,
		at: x.updated,
		record: x,
	};
	if (new Blob([JSON.stringify(JSON.stringify(snapshot))]).size > 240000)
		throw Error("Split this entry into smaller pages before saving.");
	await db.transaction("rw", db.rows, db.queue, async () => {
		const existing = await db.rows.get(x.id);
		if (existing?.value !== values.get(x.id))
			throw Error("Changed on another device. Reopen before saving.");
		if (x.kind === "page") {
			const all = (
				await db.rows.where("id").startsWith("page/").toArray()
			).flatMap((r) => (r.value ? [JSON.parse(r.value) as Page] : []));
			if (!validParent(all, x.id, x.parent))
				throw Error("Choose a parent outside this page and its children.");
			if (x.deleted && all.some((p) => !p.deleted && p.parent === x.id))
				throw Error("Move or delete child pages first.");
		}
		await db.save(x.id, record);
		await db.save(snapshot.id, JSON.stringify(snapshot));
	});
	return x;
}
