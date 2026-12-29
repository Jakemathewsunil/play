import type { SupabaseClient } from "@supabase/supabase-js";
import Dexie, { type Table } from "dexie";
import { between, readCalendar } from "./ics";
import { fresh, type Item } from "./product";

export type Feed = {
	id: string;
	version: string;
	text: string;
	/** Google refused the private link last time. The old copy is kept. */
	broken: boolean;
};
type State = { id: string; at: number; problem: "" | "setup" | "links" };
/** A view-only copy of Google events on this device. Kept apart from Play's own
 * records, so it is never synced, never backed up and can't block syncing. */
export class Shelf extends Dexie {
	declare feeds: Table<Feed, string>;
	declare state: Table<State, string>;
	constructor(name: string) {
		super(name);
		this.version(1).stores({ feeds: "id", state: "id" });
	}
}
export const shelfName = (db: string) => `google:${db}`;
export type Google = { shelf: Shelf; refresh?: () => Promise<void> };
type Reply = {
	calendars: {
		id: string;
		version?: string;
		text?: string;
		error?: boolean;
	}[];
};
export async function store(shelf: Shelf, reply: Reply, at: number) {
	if (!Array.isArray(reply?.calendars)) throw Error("Unexpected reply");
	await shelf.transaction("rw", shelf.feeds, shelf.state, async () => {
		const ids = reply.calendars.map((x) => x.id);
		await shelf.feeds.filter((f) => !ids.includes(f.id)).delete();
		for (const x of reply.calendars) {
			const old = await shelf.feeds.get(x.id);
			if (x.error)
				await shelf.feeds.put({
					id: x.id,
					version: old?.version ?? "",
					text: old?.text ?? "",
					broken: true,
				});
			else if (typeof x.text === "string" && x.version)
				await shelf.feeds.put({
					id: x.id,
					version: x.version,
					text: x.text,
					broken: false,
				});
			else if (old) await shelf.feeds.put({ ...old, broken: false });
		}
		await shelf.state.put({
			id: "state",
			at,
			problem: ids.length ? "" : "links",
		});
	});
}
export async function refresh(shelf: Shelf, service: SupabaseClient) {
	if (!navigator.onLine)
		throw Error("You’re offline. Your saved Google events still show.");
	const known = Object.fromEntries(
		(await shelf.feeds.toArray()).map((f) => [f.id, f.version]),
	);
	const { data, error } = await service.functions.invoke("google-calendar", {
		body: { known },
	});
	if (error) {
		if (!(await shelf.feeds.count()))
			await shelf.state.put({ id: "state", at: Date.now(), problem: "setup" });
		throw Error("Couldn’t reach Google Calendar. Try again in a minute.");
	}
	await store(shelf, data, Date.now());
}
/** What the feed calls itself in Google. */
export const feedName = (f: Feed) =>
	/^X-WR-CALNAME:(.*)$/m.exec(f.text)?.[1].replace(/\\(.)/g, "$1").trim() ||
	"Google calendar";
/** Google events shaped like Play events, so Plan and Home can place them. */
export function lookup(feeds: Feed[], zone: string) {
	const calendars = feeds.map((f) => ({
		name: feedName(f),
		id: f.id,
		list: readCalendar(f.text, zone),
	}));
	const memory = new Map<string, Item[]>();
	return (a: string, b: string) => {
		const k = `${a}|${b}`;
		const old = memory.get(k);
		if (old) return old;
		const blank = fresh("event", a);
		const list = calendars.flatMap((cal) =>
			between(cal.list, a, b, zone).map(
				(x): Item => ({
					...blank,
					id: `google/${cal.id}/${x.id}`,
					title: x.title,
					notes: x.notes,
					location: x.location,
					start: x.start,
					end: x.end,
					time: x.time,
					minutes: x.minutes,
					google: cal.name,
				}),
			),
		);
		memory.set(k, list);
		return list;
	};
}
