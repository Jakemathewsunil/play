import { dates } from "../product";
import type { Context } from "../work";
import { type Life, schema } from "./model";
import { bills } from "./money";
export function lifestyle(x: { kind: string }): x is Life {
	return Object.hasOwn(schema, x.kind);
}
export function calendar(c: Context, a: string, b: string) {
	const entries: { date: string; x: Life; group: string; label: string }[] = [];
	const list = c.life || [];
	function put(date: string, x: Life, group: string, label: string) {
		if (date >= a && date <= b)
			entries.push({ date, x, group, label: `${label} · ${x.title}` });
	}
	for (const { date, bill, paid } of bills(list, a, b))
		put(date, bill, "Bills", paid?.status === "Paid" ? "Paid" : "Bill");
	const trips = new Set(
		list
			.filter((x) => x.kind === "trip" && x.status !== "Cancelled")
			.map((x) => x.id),
	);
	for (const x of list) {
		if (x.kind === "meal") put(x.date, x, "Meals", x.slot);
		if (x.kind === "trip" && trips.has(x.id))
			for (const d of dates(x.date > a ? x.date : a, x.end < b ? x.end : b))
				put(d, x, "Trips", "Trip");
		if (x.kind === "activity" && trips.has(x.trip))
			put(x.date, x, "Trips", x.time ? c.time(x.time) : "Activity");
		if (x.kind === "person") {
			for (
				let year = Number(a.slice(0, 4));
				year <= Number(b.slice(0, 4));
				year++
			) {
				for (const key of ["birthday", "anniversary"] as const) {
					const date = year + x[key].slice(4);
					if (
						x[key] &&
						date >= x[key] &&
						new Date(date).toISOString().startsWith(date)
					)
						put(
							date,
							x,
							"People",
							key === "birthday" ? "Birthday" : "Anniversary",
						);
				}
			}
			put(x.next, x, "People", "Contact");
		}
		if (x.kind === "meetup" && x.status !== "Cancelled")
			put(
				x.date,
				x,
				"People",
				[
					"Meetup",
					x.time && c.time(x.time),
					list.find((p) => p.id === x.person)?.title,
				]
					.filter(Boolean)
					.join(" · "),
			);
	}
	return entries.sort((x, y) => x.date.localeCompare(y.date));
}
