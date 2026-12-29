import {
	type Item,
	type Values,
	diff,
	week,
	child,
	dates,
	weekday,
	add,
	month,
} from "./product";
export function active(x: Item, d: string) {
	return (
		x.start <= d &&
		diff(d, x.start) % x.interval === 0 &&
		(!x.end || d <= x.end) &&
		(!x.days.length || x.days.includes(weekday(d))) &&
		!x.rest.includes(weekday(d))
	);
}
export const amount = (x: Item, d: string, v: Values) =>
	Number(v.get(child("log", x, d)) || 0);
/** Any day can be checked. One outside the schedule counts only when it is. */
export const counts = (x: Item, d: string, v: Values) =>
	active(x, d) || amount(x, d, v) > 0;
export const target = (x: Item) => (x.metric === "Binary" ? 1 : x.target);
export const weekly = (x: Item) => x.metric === "Weekly target";
export function total(x: Item, d: string, w: number, v: Values) {
	if (!weekly(x)) return amount(x, d, v);
	const first = week(d, w);
	return dates(first, add(first, 6))
		.reduce((n, s) => +(n + amount(x, s, v)).toFixed(3), 0);
}
export function stats(x: Item, today: string, w: number, v: Values) {
	const periods = new Map<string, number>();
	const end = x.end && x.end < today ? x.end : today;
	const log = child("log", x, "");
	let first = x.start;
	for (const k of v.keys())
		if (k.startsWith(log) && k.slice(-10) < first && Number(v.get(k)) > 0)
			first = k.slice(-10);
	for (const s of dates(first, today))
		if (counts(x, s, v)) {
			const id = weekly(x) ? week(s, w) : s;
			periods.set(id, +((periods.get(id) || 0) + amount(x, s, v)).toFixed(3));
		}
	let current = 0,
		longest = 0;
	const finished: string[] = [],
		success: string[] = [];
	for (const [s, n] of periods) {
		const hit = n >= target(x);
		if (!hit && (weekly(x) ? add(s, 6) : s) >= today && end === today) continue;
		finished.push(s);
		if (hit) success.push(s);
		current = hit ? current + 1 : 0;
		longest = Math.max(current, longest);
	}
	function rate(from: string) {
		const count = finished.filter((s) => s >= from).length,
			met = success.filter((s) => s >= from).length;
		return count
			? `${met}/${count} · ${Math.round((100 * met) / count)}%`
			: "No closed periods";
	}
	return {
		current,
		longest,
		week: rate(week(today, w)),
		month: rate(month(today)),
		year: rate(`${today.slice(0, 4)}-01-01`),
		all: rate(""),
	};
}
