// Reads the calendar format Google exports. Times are kept as "wall" clocks
// (milliseconds as if UTC) until they are turned into real moments.
const DAY = 86400000;
const codes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
type Rule = {
	freq: string;
	interval: number;
	count: number;
	until: string;
	days: { n: number; day: number }[];
	monthDays: number[];
	months: number[];
	pos: number[];
	weekStart: number;
};
type Entry = {
	uid: string;
	title: string;
	location: string;
	notes: string;
	allDay: boolean;
	zone: string;
	start: number;
	length: number;
	rule?: Rule;
	skip: Set<number>;
	extra: number[];
	/** Set when this replaces one date of a repeating event. */
	replaces?: number;
	cancelled: boolean;
};
export type Calendar = Entry[];
export type Occurrence = {
	id: string;
	title: string;
	location: string;
	notes: string;
	start: string;
	end: string;
	time: string;
	minutes: number;
};
const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string) {
	let f = formats.get(zone);
	if (!f) {
		f = new Intl.DateTimeFormat("en-US", {
			timeZone: zone,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			second: "numeric",
		});
		formats.set(zone, f);
	}
	return f;
}
/** The clock on the wall in a zone at a real moment. */
function wall(at: number, zone: string) {
	const p: Record<string, number> = {};
	for (const { type, value } of format(zone).formatToParts(at))
		p[type] = Number(value);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
/** The real moment a wall clock shows a time. */
function moment(clock: number, zone: string) {
	const first = clock - (wall(clock, zone) - clock);
	const second = clock - (wall(first, zone) - first);
	return wall(second, zone) === clock ? second : first;
}
function usable(zone: string | undefined, fallback: string) {
	if (!zone) return fallback;
	try {
		format(zone);
		return zone;
	} catch {
		return fallback;
	}
}
function stamp(value: string) {
	const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?)?(Z)?$/.exec(value);
	if (!m) throw Error("Unreadable date");
	return {
		clock: Date.UTC(
			+m[1],
			+m[2] - 1,
			+m[3],
			+(m[4] || 0),
			+(m[5] || 0),
			+(m[6] || 0),
		),
		date: !m[4],
		utc: !!m[7],
	};
}
function length(value: string) {
	const m =
		/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
			value,
		);
	if (!m) return 0;
	const [w, d, h, min, s] = m.slice(1).map((x) => Number(x || 0));
	return (((w * 7 + d) * 24 + h) * 60 + min) * 60000 + s * 1000;
}
const text = (s: string) =>
	s.replace(/\\([nN;,\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
function rule(value: string): Rule {
	const p = Object.fromEntries(value.split(";").map((s) => s.split("=")));
	const numbers = (s?: string) => (s ? s.split(",").map(Number) : []);
	return {
		freq: p.FREQ,
		interval: Math.max(1, Number(p.INTERVAL) || 1),
		count: Number(p.COUNT || 0),
		until: p.UNTIL || "",
		days: (p.BYDAY ? p.BYDAY.split(",") : []).map((s: string) => ({
			n: Number(s.slice(0, -2) || 0),
			day: codes.indexOf(s.slice(-2)),
		})),
		monthDays: numbers(p.BYMONTHDAY),
		months: numbers(p.BYMONTH),
		pos: numbers(p.BYSETPOS),
		weekStart: Math.max(0, codes.indexOf(p.WKST || "MO")),
	};
}
export function readCalendar(source: string, fallback: string): Calendar {
	const lines = source.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
	const list: Calendar = [];
	let zone = fallback,
		inside = false,
		nested = 0,
		fields: { name: string; zone?: string; value: string }[] = [];
	for (const line of lines) {
		if (line === "BEGIN:VEVENT") {
			inside = true;
			nested = 0;
			fields = [];
			continue;
		}
		if (line === "END:VEVENT") {
			inside = false;
			try {
				list.push(entry(fields, zone));
			} catch {
				// One unreadable event must not hide the others.
			}
			continue;
		}
		const m = /^([A-Z-]+)((?:;[^:;"=]+=(?:"[^"]*"|[^:;"]*))*):(.*)$/.exec(line);
		if (!m) continue;
		if (!inside) {
			if (m[1] === "X-WR-TIMEZONE") zone = usable(m[3], fallback);
			continue;
		}
		if (m[1] === "BEGIN") nested++;
		else if (m[1] === "END") nested--;
		else if (!nested)
			fields.push({
				name: m[1],
				zone: /;TZID="?([^;"]+)"?/.exec(m[2])?.[1],
				value: m[3],
			});
	}
	return list;
}
function entry(
	fields: { name: string; zone?: string; value: string }[],
	calendarZone: string,
): Entry {
	const get = (name: string) => fields.find((f) => f.name === name);
	const first = get("DTSTART");
	if (!first) throw Error("No start");
	const s = stamp(first.value);
	const zone = s.utc ? "UTC" : usable(first.zone, calendarZone);
	const at = (f: { zone?: string; value: string }, value = f.value) => {
		const t = stamp(value);
		return s.date || t.date
			? t.clock
			: moment(t.clock, t.utc ? "UTC" : usable(f.zone, calendarZone));
	};
	const every = (name: string) =>
		fields
			.filter((f) => f.name === name)
			.flatMap((f) =>
				f.value.split(",").map((v) => at(f, v.split("/")[0])),
			);
	const end = get("DTEND"),
		duration = get("DURATION"),
		repeat = get("RRULE"),
		replaces = get("RECURRENCE-ID");
	return {
		uid: get("UID")?.value || first.value,
		title: text(get("SUMMARY")?.value || "").trim() || "(No title)",
		location: text(get("LOCATION")?.value || ""),
		notes: text(get("DESCRIPTION")?.value || ""),
		allDay: s.date,
		zone,
		start: s.clock,
		length: Math.max(
			0,
			end
				? at(end) - at(first)
				: duration
					? length(duration.value)
					: s.date
						? DAY
						: 0,
		),
		rule: repeat && rule(repeat.value),
		skip: new Set(every("EXDATE")),
		extra: every("RDATE"),
		replaces: replaces && at(replaces),
		cancelled: get("STATUS")?.value === "CANCELLED",
	};
}
const weekday = (t: number) => new Date(t).getUTCDay();
/** Every date in one month that a rule asks for, at midnight. */
function inMonth(r: Rule, year: number, month: number, own: number) {
	const size = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
	const out: number[] = [];
	for (let n = 1; n <= size; n++) {
		const t = Date.UTC(year, month, n);
		const byDay = r.days.some(
			(d) =>
				d.day === weekday(t) &&
				(!d.n ||
					(d.n > 0
						? Math.ceil(n / 7) === d.n
						: Math.ceil((size - n + 1) / 7) === -d.n)),
		);
		const byDate = r.monthDays.some((d) => (d > 0 ? d : size + d + 1) === n);
		if (
			r.days.length || r.monthDays.length
				? (!r.days.length || byDay) && (!r.monthDays.length || byDate)
				: n === own
		)
			out.push(t);
	}
	return out;
}
/** Wall clock starts of a repeating event up to a limit, oldest first. */
function repeats(e: Entry, r: Rule, from: number, to: number) {
	const out: number[] = [];
	const midnight = Math.floor(e.start / DAY) * DAY,
		time = e.start - midnight,
		d = new Date(e.start);
	const y = d.getUTCFullYear(),
		m = d.getUTCMonth(),
		own = d.getUTCDate();
	const until = r.until ? stamp(r.until) : undefined;
	const over = (t: number) =>
		!!until &&
		(until.date
			? Math.floor(t / DAY) * DAY > until.clock
			: e.allDay
				? t > until.clock
				: moment(t, e.zone) > (until.utc ? until.clock : moment(until.clock, e.zone)));
	const weekFirst = midnight - ((weekday(midnight) - r.weekStart + 7) % 7) * DAY;
	const step =
		{ DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }[r.freq] ?? 0;
	if (!step) return e.start <= to ? [e.start] : [];
	// Without a count, old repeats can be skipped rather than walked through.
	let i = r.count
		? 0
		: Math.max(0, Math.floor((from - midnight) / (step * r.interval * DAY)) - 1);
	for (let seen = 0; ; i++) {
		const n = i * r.interval;
		let set: number[], first: number;
		if (r.freq === "DAILY") {
			first = midnight + n * DAY;
			const day = new Date(first),
				size = new Date(
					Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0),
				).getUTCDate();
			set =
				(!r.days.length || r.days.some((x) => x.day === day.getUTCDay())) &&
				(!r.monthDays.length ||
					r.monthDays.some(
						(x) => (x > 0 ? x : size + x + 1) === day.getUTCDate(),
					))
					? [first]
					: [];
		} else if (r.freq === "WEEKLY") {
			first = weekFirst + n * 7 * DAY;
			const days = r.days.length ? r.days.map((x) => x.day) : [weekday(midnight)];
			set = Array.from({ length: 7 }, (_, k) => first + k * DAY).filter((t) =>
				days.includes(weekday(t)),
			);
		} else if (r.freq === "MONTHLY") {
			first = Date.UTC(y, m + n, 1);
			const at = new Date(first);
			set = inMonth(r, at.getUTCFullYear(), at.getUTCMonth(), own);
		} else {
			first = Date.UTC(y + n, 0, 1);
			set = (r.months.length ? [...r.months].sort((a, b) => a - b) : [m + 1])
				.flatMap((x) => inMonth(r, y + n, x - 1, own));
		}
		if (first > to) return out;
		if (r.months.length)
			set = set.filter((t) => r.months.includes(new Date(t).getUTCMonth() + 1));
		if (r.pos.length)
			set = set.filter(
				(_, k) => r.pos.includes(k + 1) || r.pos.includes(k - set.length),
			);
		for (const t of set) {
			const start = t + time;
			if (start < e.start) continue;
			if (over(start) || start > to) return out;
			seen++;
			if (start >= from) out.push(start);
			if (r.count && seen >= r.count) return out;
		}
	}
}
const iso = (t: number) => new Date(t).toISOString();
/** Events that touch the days from a to b, shown in the given time zone. */
export function between(
	list: Calendar,
	a: string,
	b: string,
	zone: string,
): Occurrence[] {
	const first = Date.parse(a),
		last = Date.parse(b) + DAY;
	const replaced = new Set(
		list.filter((e) => e.replaces !== undefined).map((e) => `${e.uid}|${e.replaces}`),
	);
	const out: Occurrence[] = [];
	for (const e of list) {
		if (e.cancelled) continue;
		const from = first - e.length - 2 * DAY,
			to = last + 2 * DAY;
		const real = (t: number) => (e.allDay ? t : moment(t, e.zone));
		let starts = (
			e.rule ? repeats(e, e.rule, from, to) : [e.start]
		).map(real);
		if (e.replaces === undefined)
			starts = [...new Set([...starts, ...e.extra])].filter(
				(t) => !e.skip.has(t) && !replaced.has(`${e.uid}|${t}`),
			);
		for (const t of starts) {
			const shown = e.allDay ? t : wall(t, zone);
			const finish = e.allDay
				? shown + Math.max(DAY, e.length)
				: shown + Math.max(60000, e.length);
			if (finish <= first || shown >= last) continue;
			const start = iso(shown);
			out.push({
				id: `${e.uid}|${e.replaces ?? t}`,
				title: e.title,
				location: e.location,
				notes: e.notes,
				start: start.slice(0, 10),
				end: e.allDay ? iso(finish - DAY).slice(0, 10) : "",
				time: e.allDay ? "" : start.slice(11, 16),
				minutes: e.allDay ? 60 : Math.max(1, Math.round(e.length / 60000)),
			});
		}
	}
	return out.sort((x, y) =>
		(x.start + x.time).localeCompare(y.start + y.time),
	);
}
