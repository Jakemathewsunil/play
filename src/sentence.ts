// Turns a typed sentence into a task, event, project or goal.
// Plain patterns only: nothing leaves the device. Anything not recognised
// stays in the title, so no words are lost without showing in the preview.
import {
	add,
	clock,
	fresh,
	iso,
	mins,
	month,
	week,
	weekday,
	weekdays,
	type Item,
} from "./product";
import { make, type Doc } from "./vision/model";

export const sorts = ["task", "event", "project", "goal"] as const;
export type Sort = (typeof sorts)[number];
export type Plan = {
	sort: Sort;
	title: string;
	start: string;
	/** Last day of an event, project or goal. */
	end: string;
	due: string;
	time: string;
	/** Length of the block. 0 when none was typed. */
	minutes: number;
	remind: string;
	priority: string;
	repeat: string;
	interval: number;
	unit: string;
	days: number[];
	until: string;
};
/** A day has the same first and last date. Broad ones are whole months, weeks or years. */
type Span = { first: string; last: string; broad?: boolean; today?: boolean };

const months =
	"jan(?:uary|urary|uray)?|feb(?:ruary|uary|urary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const fullDays =
	"sunday|monday|tuesday|wednesday|thursday|friday|saturday";
const shortDays = "sun|mon|tues?|wed|thu(?:rs?)?|fri|sat";
const anyDay = `(?:${fullDays}|${shortDays})`;
// Marks the place of a phrase that was understood and taken out.
const gap = "¦";
const stop = `(?=\\s*(?:$|[,.;!?${gap}]|(?:on|at|by|with|for|from|in|every|until|till|high|low|medium|urgent)\\b))`;
const dayOf = (s: string) =>
	weekdays.findIndex((d) => s.toLowerCase().startsWith(d.toLowerCase()));
const monthOf = (s: string) =>
	"janfebmaraprmayjunjulaugsepoctnovdec".indexOf(s.slice(0, 3).toLowerCase()) /
	3;
const two = (n: number) => String(n).padStart(2, "0");
const lastOf = (d: string) => add(month(d, 1), -1);
function exact(y: number, m: number, d: number) {
	const s = `${y}-${two(m)}-${two(d)}`;
	const t = new Date(`${s}T00:00:00Z`);
	return y >= 1900 && y <= 2200 && !Number.isNaN(+t) && iso(t) === s ? s : "";
}
/** The next time this day and month comes round, today included. */
function coming(m: number, d: number, today: string) {
	const y = +today.slice(0, 4);
	for (let i = 0; i < 9; i++) {
		const s = exact(y + i, m, d);
		if (s && s >= today) return s;
	}
	return "";
}
const one = (d: string): Span | undefined =>
	d ? { first: d, last: d } : undefined;
const numbers =
	"one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen".split(
		" ",
	);
const amount = (s: string) =>
	/^an?$/i.test(s)
		? 1
		: /couple/i.test(s)
			? 2
			: /few/i.test(s)
				? 3
				: numbers.indexOf(s.toLowerCase()) + 1 || Number(s);
// "2-3 weeks" is read as the longer one.
const count = `(?:\\d{1,2}\\s*(?:-|–|to|or)\\s*)?(\\d{1,3}|(?:an?\\s+)?couple(?:\\s+of)?|(?:a\\s+)?few|an?|${numbers.join("|")})`;
const units =
	"((?:working|business)\\s+day|day|week|fortnight|month|year)s?";
/** Moves a date by so many days, working days, weeks, months or years. */
function shift(d: string, n: number, unit: string) {
	if (/^(?:working|business)/i.test(unit)) {
		const step = Math.sign(n);
		for (let left = Math.abs(n); left > 0; ) {
			d = add(d, step);
			if (weekday(d) % 6) left--;
		}
		return d;
	}
	if (/^(?:day|week|fortnight)/i.test(unit))
		return add(d, n * (/^d/i.test(unit) ? 1 : /^w/i.test(unit) ? 7 : 14));
	const first = month(d, n * (/^y/i.test(unit) ? 12 : 1));
	const same = add(first, +d.slice(8) - 1);
	return same > lastOf(first) ? lastOf(first) : same;
}

// "January", "January 2027", "January next year", "next month", "the month".
const someMonth = `(?:(?:(?:the|this|next)\\s+)?month|(?:${months})(?:,?\\s+(?:20\\d\\d|next\\s+year))?)`;
/** The first days of the months these words can mean, soonest first. */
function monthsIn(s: string, today: string) {
	if (/month$/i.test(s))
		return /^next/i.test(s)
			? [month(today, 1)]
			: /^this/i.test(s)
				? [month(today)]
				: [month(today), month(today, 1)];
	const n = monthOf(s) + 1;
	const year = /next\s+year$/i.test(s)
		? +today.slice(0, 4) + 1
		: +(s.match(/20\d\d$/)?.[0] ?? 0);
	if (year) return [exact(year, n, 1)];
	const first = coming(n, 1, month(today));
	return [first, month(first, 12)];
}
/** The first of these that is not over yet, without the days already gone. */
function soonest(
	from: string[],
	today: string,
	read: (first: string) => Span | undefined,
) {
	for (const d of from) {
		const x = read(d);
		if (x && x.last >= today)
			return { ...x, first: x.first < today ? today : x.first };
	}
}
const nth = "(1st|2nd|3rd|4th|5th|first|second|third|fourth|fifth|last)";
const nthOf = (s: string) =>
	/^last$/i.test(s)
		? 0
		: +s[0] ||
			["first", "second", "third", "fourth", "fifth"].indexOf(s.toLowerCase()) + 1;
/** Week 2 is the 8th to the 14th. It starts on the Monday in it. */
function weekOf(first: string, n: number): Span | undefined {
	const end = lastOf(first);
	const a = n ? add(first, 7 * (n - 1)) : add(end, -6);
	if (a > end) return;
	const b = add(a, 6) > end ? end : add(a, 6);
	const monday = week(add(a, 6), 1);
	return { first: monday > b ? a : monday, last: b };
}
/** The start, middle or end of a week, month or year. */
function partOf(part: string, first: string, unit: string): Span | undefined {
	const p = part.toLowerCase();
	const [middle, early, late, last] = /^w/i.test(unit)
		? [2, 1, 4, 6].map((n) => add(first, n))
		: /^m/i.test(unit)
			? [add(first, 14), add(first, 9), add(first, 20), lastOf(first)]
			: [month(first, 6), lastOf(month(first, 2)), month(first, 9), add(month(first, 12), -1)];
	if (/^(?:start|beginning)$/.test(p)) return one(first);
	if (/^mid/.test(p)) return one(middle);
	const broad = /^y/i.test(unit);
	return p === "early"
		? { first, last: early, broad }
		: { first: late, last, broad };
}
const nextWeeks =
	"(this\\s+week|next\\s+week|(?:the\\s+)?week\\s+after\\s+next|next\\s+(?:to\\s+)?next\\s+week)";
const inWeek = (s: string, d: string, today: string) => {
	const n = /^this/i.test(s) ? 0 : /^next\s+week$/i.test(s) ? 7 : 14;
	const x = add(week(today, 1), n + ((dayOf(d) + 6) % 7));
	return x < today ? undefined : one(x);
};
// One exact day, written with numbers.
const numbered = `\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+(?:${months})(?:,?\\s+20\\d\\d)?|(?:${months})\\s+\\d{1,2}(?:st|nd|rd|th)?(?![\\d:]|\\s*[ap]\\.?m)(?:,?\\s+20\\d\\d)?`;

// Every way to write a date, with how to read it.
// A longer phrase comes before the shorter one it starts with.
const forms: [string, (m: string[], today: string) => Span | undefined][] = [
	[
		`(?:the\\s+)?${nth}\\s+week(?:\\s+(?:of|in)\\s+(${someMonth})|\\s+(?!may\\b)(${someMonth}))`,
		(m, t) =>
			soonest(monthsIn(m[2] || m[3], t), t, (d) => weekOf(d, nthOf(m[1]))),
	],
	[
		`(?!may\\b|month\\b)(${someMonth})(?:['’]s)?,?\\s+(?:the\\s+)?${nth}\\s+week`,
		(m, t) => soonest(monthsIn(m[1], t), t, (d) => weekOf(d, nthOf(m[2]))),
	],
	[
		`(?:the\\s+)?${nth}\\s+(${anyDay})\\s+(?:of|in)\\s+(${someMonth})`,
		(m, t) =>
			soonest(monthsIn(m[3], t), t, (first) => {
				const n = nthOf(m[1]);
				const from = n ? add(first, 7 * (n - 1)) : add(lastOf(first), -6);
				const d = add(from, (dayOf(m[2]) - weekday(from) + 7) % 7);
				return d > lastOf(first) ? undefined : one(d);
			}),
	],
	[
		"(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)\\s+(?:of\\s+)?((?:the|this|next)\\s+month)",
		(m, t) =>
			soonest(monthsIn(m[2], t), t, (d) =>
				one(exact(+d.slice(0, 4), +d.slice(5, 7), +m[1])),
			),
	],
	[
		"((?:this|next)\\s+month),?\\s+(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)",
		(m, t) =>
			soonest(monthsIn(m[1], t), t, (d) =>
				one(exact(+d.slice(0, 4), +d.slice(5, 7), +m[2])),
			),
	],
	[
		`(?:the\\s+)?(?:(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${months})|(${months})\\s+(\\d{1,2})(?:st|nd|rd|th)?),?\\s+next\\s+year`,
		(m, t) =>
			one(exact(+t.slice(0, 4) + 1, monthOf(m[2] || m[3]) + 1, +(m[1] || m[4]))),
	],
	// "Friday 8 January": the date decides.
	[
		`${anyDay},?\\s+(${numbered}|the\\s+\\d{1,2}(?:st|nd|rd|th)${stop})`,
		(m, t) => when(m[1], t, false),
	],
	[`(${numbered}),?\\s+(?:${fullDays})`, (m, t) => when(m[1], t, false)],
	[
		`(?:the\\s+)?week\\s+of\\s+(${numbered})`,
		(m, t) => {
			const d = when(m[1], t, false);
			if (!d) return;
			const first = week(d.first, 1);
			return { first: first < t && d.first >= t ? t : first, last: add(first, 6) };
		},
	],
	[
		`(${anyDay})\\s+(?:(?:of|in)\\s+)?${nextWeeks}`,
		(m, t) => inWeek(m[2], m[1], t),
	],
	[
		`${nextWeeks},?\\s+(?:on\\s+)?(${anyDay})`,
		(m, t) => inWeek(m[1], m[2], t),
	],
	[
		"(?:the\\s+)?(?:(week|month|year)\\s+after\\s+next(?!\\s+(?:week|month|year))|next\\s+(?:to\\s+)?next\\s+(week|month|year))",
		(m, t) => {
			const unit = m[1] || m[2];
			if (/week/i.test(unit)) {
				const first = add(week(t, 1), 14);
				return { first, last: add(first, 6) };
			}
			if (/month/i.test(unit))
				return { first: month(t, 2), last: lastOf(month(t, 2)), broad: true };
			const y = +t.slice(0, 4) + 2;
			return { first: `${y}-01-01`, last: `${y}-12-31`, broad: true };
		},
	],
	[
		"(?:(?:the\\s+)?(start|beginning|middle)\\s+of|(early|mid|late))[\\s-]+(?:(the|this|next)\\s+)(week|month|year)",
		(m, t) => {
			const u = m[4].toLowerCase();
			const at = (n: number) =>
				u === "week"
					? add(week(t, 1), 7 * n)
					: u === "month"
						? month(t, n)
						: `${+t.slice(0, 4) + n}-01-01`;
			const which = m[3].toLowerCase();
			return soonest(
				which === "next" ? [at(1)] : which === "this" ? [at(0)] : [at(0), at(1)],
				t,
				(d) => partOf(m[1] || m[2], d, u),
			);
		},
	],
	[
		`(?:(?:the\\s+)?(start|beginning|middle)\\s+of|(early|mid|late))[\\s-]+((?:${months})(?:,?\\s+(?:20\\d\\d|next\\s+year))?)`,
		(m, t) =>
			soonest(monthsIn(m[3], t), t, (d) => partOf(m[1] || m[2], d, "month")),
	],
	[
		`(${months})\\s+next\\s+year`,
		(m, t) => {
			const [first] = monthsIn(m[0], t);
			return { first, last: lastOf(first), broad: true };
		},
	],
	[
		`(?:next|(?:this|coming)(?!\\s+may\\b))\\s+(${months})`,
		(m, t) => {
			let first = coming(monthOf(m[1]) + 1, 1, month(t));
			if (/^next/i.test(m[0]) && first <= t) first = month(first, 12);
			return { first: first < t ? t : first, last: lastOf(first), broad: true };
		},
	],
	["(?:eod|cob)", (_, t) => one(t)],
	["eow", (_, t) => one(add(week(t, 1), 6))],
	["eom", (_, t) => one(lastOf(t))],
	["eoy", (_, t) => one(`${t.slice(0, 4)}-12-31`)],
	[
		`${count}\\s+${units}\\s+(?:later|from\\s+(?:now|today))`,
		(m, t) => one(shift(t, amount(m[1]), m[2])),
	],
	["(\\d{4})-(\\d{2})-(\\d{2})", (m) => one(exact(+m[1], +m[2], +m[3]))],
	[
		"(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})",
		(m) => one(exact(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])),
	],
	[
		`(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${months})(?:,?\\s+(20\\d\\d))?`,
		(m, t) =>
			one(
				m[3]
					? exact(+m[3], monthOf(m[2]) + 1, +m[1])
					: coming(monthOf(m[2]) + 1, +m[1], t),
			),
	],
	[
		`(${months})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:]|\\s*[ap]\\.?m)(?:,?\\s+(20\\d\\d))?`,
		(m, t) =>
			one(
				m[3]
					? exact(+m[3], monthOf(m[1]) + 1, +m[2])
					: coming(monthOf(m[1]) + 1, +m[2], t),
			),
	],
	[
		`(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?(next\\s+)?(day|week|month|year)`,
		(m, t) => {
			const n = m[1] ? 1 : 0;
			switch (m[2].toLowerCase()) {
				case "day":
					return one(add(t, n));
				case "week":
					return one(add(week(t, 1), 6 + 7 * n));
				case "month":
					return one(lastOf(month(t, n)));
				default:
					return one(`${+t.slice(0, 4) + n}-12-31`);
			}
		},
	],
	[
		`(?:the\\s+)?end\\s+of\\s+(${months})(?:\\s+(20\\d\\d))?`,
		(m, t) => {
			const n = monthOf(m[1]) + 1;
			const first = m[2]
				? exact(+m[2], n, 1)
				: coming(n, 1, month(t));
			return one(lastOf(first));
		},
	],
	["(?:the\\s+)?end\\s+of\\s+(20\\d\\d)", (m) => one(`${m[1]}-12-31`)],
	[
		`(${months})\\s+(20\\d\\d)`,
		(m) => {
			const first = exact(+m[2], monthOf(m[1]) + 1, 1);
			return { first, last: lastOf(first), broad: true };
		},
	],
	["(?:the\\s+)?day\\s+after\\s+tomorrow", (_, t) => one(add(t, 2))],
	["tom+or+ow|tomo|tmrw|tmrow|tmr|2moro", (_, t) => one(add(t, 1))],
	["(?:later\\s+)?today", (_, t) => one(t)],
	[
		"(?:this\\s+|the\\s+)?(next\\s+)?weekend",
		(m, t) => {
			const first = add(week(t, 1), m[1] ? 12 : 5);
			return { first: first < t ? t : first, last: add(week(t, 1), m[1] ? 13 : 6) };
		},
	],
	[
		"next\\s+(week|month|year)",
		(m, t) => {
			if (/week/i.test(m[1])) {
				const first = add(week(t, 1), 7);
				return { first, last: add(first, 6) };
			}
			if (/month/i.test(m[1]))
				return { first: month(t, 1), last: lastOf(month(t, 1)), broad: true };
			const y = +t.slice(0, 4) + 1;
			return { first: `${y}-01-01`, last: `${y}-12-31`, broad: true };
		},
	],
	[
		"(?:later\\s+)?this\\s+(week|month|year)",
		(m, t) => ({
			first: t,
			last: /week/i.test(m[1])
				? add(week(t, 1), 6)
				: /month/i.test(m[1])
					? lastOf(t)
					: `${t.slice(0, 4)}-12-31`,
			broad: true,
		}),
	],
	[
		`next\\s+(${anyDay})`,
		// "Next Friday" is the Friday of next week.
		(m, t) => one(add(week(t, 1), 7 + ((dayOf(m[1]) + 6) % 7))),
	],
	[
		`(?:(?:this|coming)\\s+(${anyDay})|(${fullDays})|(${shortDays})(?=\\s*(?:$|[,${gap}]|at\\b|\\d)))`,
		(m, t) => {
			const n = (dayOf(m[1] || m[2] || m[3]) - weekday(t) + 7) % 7;
			return { first: add(t, n), last: add(t, n), today: !n };
		},
	],
	[
		`(?:in|after)\\s+${count}\\s+${units}(?:['’]?\\s+time|\\s+from\\s+(?:now|today))?`,
		(m, t) => one(shift(t, amount(m[1]), m[2])),
	],
	[
		`the\\s+(\\d{1,2})(?:st|nd|rd|th)${stop}`,
		(m, t) => {
			for (let i = 0; i < 3; i++) {
				const first = month(t, i);
				const d = exact(+first.slice(0, 4), +first.slice(5, 7), +m[1]);
				if (d && d >= t) return one(d);
			}
		},
	],
];
// Too vague on their own ("may", "2027"), so they need a word like "by" first.
const vague: typeof forms = [
	[
		"(?:the\\s+|this\\s+)?(month|year)[\\s-]end",
		(m, t) => one(/month/i.test(m[1]) ? lastOf(t) : `${t.slice(0, 4)}-12-31`),
	],
	[
		`(${months})`,
		(m, t) => {
			const first = coming(monthOf(m[1]) + 1, 1, month(t));
			return { first: first < t ? t : first, last: lastOf(first), broad: true };
		},
	],
	[
		"(20\\d\\d)",
		(m, t) =>
			m[1] < t.slice(0, 4)
				? undefined
				: {
						first: m[1] === t.slice(0, 4) ? t : `${m[1]}-01-01`,
						last: `${m[1]}-12-31`,
						broad: true,
					},
	],
	[
		"(\\d{1,2})/(\\d{1,2})",
		(m, t) => one(coming(+m[2], +m[1], t)),
	],
	[
		`(${shortDays})`,
		(m, t) => {
			const n = (dayOf(m[1]) - weekday(t) + 7) % 7;
			return { first: add(t, n), last: add(t, n), today: !n };
		},
	],
];
function when(s: string, today: string, loose: boolean): Span | undefined {
	for (const [form, read] of loose ? [...forms, ...vague] : forms) {
		const m = s.match(new RegExp(`^(?:${form})$`, "i"));
		const span = m && read(m, today);
		if (span) return span;
	}
}
// The same patterns without numbered groups, to use inside a longer one.
const plain = (list: typeof forms) =>
	list
		.map(([f]) => f.replace(/\((?!\?)/g, "(?:"))
		.join("|");
const single = `(?:${plain(forms)})`;
// Counted from another date: "3 days before 20 January", "a week from Friday".
const counted = `(?:${count}|the)\\s+${units}\\s+(after|before|from)\\s+(${single})`;
forms.unshift(
	[
		counted,
		(m, t) => {
			const d = when(m[4], t, false);
			if (!d) return;
			const n = m[1] ? amount(m[1]) : 1;
			const x = /before/i.test(m[3])
				? shift(d.first, -n, m[2])
				: shift(d.first, n, m[2]);
			return x < t ? undefined : one(x);
		},
	],
	[
		`(?:eod|cob|(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?day)\\s+(?:on\\s+)?(${single})`,
		(m, t) => when(m[1], t, false),
	],
);
const strict = `(?:${plain(forms)})`;
const relaxed = `(?:${plain([...forms, ...vague])})`;
const edge = "(?![\\w/]|['’]s)";

const nouns =
	/\b(?:meeting|appointment|party|wedding|concert|interview|webinar|conference|workshop|seminar|ceremony|festival|birthday|anniversary|reunion|dinner|lunch|breakfast|brunch|flight|movie|match|exam|class|lecture|session|event)\b/i;
const calls = /^(?:video |phone |zoom )?(?:call|meet|coffee) with\b/i;
const verbs =
	/^(?:do|prepare|prep|plan|buy|book|get|order|send|email|mail|message|text|call|phone|reply|respond|write|draft|make|create|design|edit|finish|complete|submit|review|read|study|revise|research|find|check|confirm|cancel|reschedule|pay|clean|cook|pack|print|update|fix|build|start|organi[sz]e|arrange|ask|tell|invite|bring|pick|collect|return|register|apply|practi[sc]e|learn|upload|download|post|record|set|remember|watch)\b/i;

export function understand(text: string, now: string, chosen?: Sort): Plan {
	const today = now.slice(0, 10);
	let s = text.replaceAll(gap, " ").replace(/\s+/g, " ").trim();
	// Words in double quotes are the title, exactly as typed.
	let quoted = "";
	s = s.replace(/["“”]([^"“”]+)["“”]/, (_, q) => {
		quoted = q.trim();
		return quoted ? gap : "";
	});
	// "Next week on Friday" is one date, not two.
	s = s.replace(
		new RegExp(`\\b((?:this|next)\\s+(?:week|month)),?\\s+on\\s+(?=(?:the\\s+)?\\d|${anyDay}\\b)`, "i"),
		"$1 ",
	);
	let sort: Sort | undefined;
	let duty = false,
		reminder = false;
	const cut = (r: RegExp, use: (m: string[]) => boolean | undefined) => {
		let used = false;
		s = s.replace(r, (...a) => {
			const all = a[0] as string;
			if (used || use(a.slice(0, a.findIndex((v) => typeof v === "number"))) === false)
				return all;
			used = true;
			return ` ${gap} `;
		});
		return used;
	};

	// What to make.
	s = s.replace(/^(?:please|(?:can|could) you)\s+/i, "");
	s = s.replace(
		/^(?:(?:i|we)\s+(?:have to|need to|must|should|want to|would like to|wanna|gotta|have got to)|i['’](?:ve got to|d like to)|need to|have to|remember to|don['’]?t forget to|(remind me)(?:\s+to)?|to-?do\s*:)\s+/i,
		(_, r) => {
			duty = true;
			reminder = !!r;
			return "";
		},
	);
	const link =
		"(?:\\s*[:–-]\\s*|\\s+(?:called|named|titled|of|to|about|for(?!\\s+\\d))\\s+|\\s+|$)";
	for (const r of [
		`^(?:make|create|add|set|start|begin|schedule)\\s+(?:me\\s+)?(?:(?:a|an|the|my)\\s+(?:new\\s+)?|new\\s+)(goal|project|task|event)\\b${link}`,
		`^(?:a\\s+)?new\\s+(goal|project|task|event)\\b${link}`,
		`^(?:make|create|add|set)\\s+(goal|task)\\b${link}`,
		`^(goal|project|task|event)\\s*[:–-]\\s*`,
		`^(?:make|create|add|start)\\s+(project|event)\\s*(?::|\\s(?:called|named|titled)\\s)\\s*`,
		"^(goal)\\s+(?:to|of|is to)\\s+",
		"^my\\s+(goal)\\s+is\\s+(?:to\\s+)?",
	]) {
		const m = s.match(new RegExp(r, "i"));
		if (!m) continue;
		sort = m[1].toLowerCase() as Sort;
		s = s.slice(m[0].length);
		break;
	}
	let guess = false;
	if (!sort && !duty) {
		const have = s.match(/^(?:i|we)(?:\s+have|['’]ve got)\s+(?:an?\s+)?/i);
		const rest = s
			.slice(have?.[0].length ?? 0)
			.replace(/^(?:schedule\s+(?:an?\s+)?|(?:add|create)\s+an?\s+)(?=\S+(?:\s+\S+)?)/i, (m) =>
				nouns.test(s.slice(m.length).split(" ").slice(0, 2).join(" ")) ? "" : m,
			);
		const start = rest.replace(
			new RegExp(`^(?:on\\s+)?(?:tonight|${strict}),?\\s+`, "i"),
			"",
		);
		if (calls.test(rest) || (nouns.test(rest) && !verbs.test(start))) {
			guess = true;
			s = rest;
		}
	}
	const kind: Sort = chosen ?? sort ?? (guess ? "event" : "task");
	const timed = kind === "task" || kind === "event";
	const x: Plan = {
		sort: kind,
		title: "",
		start: "",
		end: "",
		due: "",
		time: "",
		minutes: 0,
		remind: "",
		priority: "None",
		repeat: "Never",
		interval: 1,
		unit: "Daily",
		days: [],
		until: "",
	};
	let sameDay = false;

	if (timed) {
		s = s
			.replace(/\btonight\b/i, "today night")
			.replace(/\bthis (morning|afternoon|evening)\b/i, "today $1")
			.replace(/\b(?:every|each) (morning|afternoon|evening|night)\b/i, "every day $1");
		// How often.
		const again = (repeat: string, p: Partial<Plan> = {}) => {
			Object.assign(x, { repeat }, p);
			return true;
		};
		const custom = (n: number, unit: string) =>
			n > 0 &&
			(n === 1 ? again(unit) : again("Custom", { interval: n, unit }));
		const every: Record<string, string> = {
			day: "Daily",
			week: "Weekly",
			month: "Monthly",
			year: "Yearly",
		};
		const listed = `${anyDay}s?(?:(?:\\s*,\\s*|\\s+)(?:and\\s+|&\\s*)?${anyDay}s?)*`;
		cut(
			/\b(?:on )?(?:every|each|the) (\d{1,2})(?:st|nd|rd|th) of (?:every|each) month\b/i,
			(m) => {
				const d = when(`the ${m[1]}th`, today, false);
				if (!d) return false;
				x.start = d.first;
				return again("Monthly");
			},
		) ||
			cut(/\b(?:every|each) (?:weekday|working day)s?\b/i, () =>
				again("Weekdays", { days: [1, 2, 3, 4, 5] }),
			) ||
			cut(/\b(?:every|each) weekend\b/i, () =>
				again("Weekdays", { days: [0, 6] }),
			) ||
			cut(new RegExp(`\\b(?:on\\s+)?(?:every|each)\\s+(${listed})\\b`, "i"), (m) => {
				const days = [
					...new Set(
						(m[1].match(new RegExp(`\\b${anyDay}`, "gi")) || []).map(dayOf),
					),
				].sort();
				return days.length === 1
					? again("Weekly", { days })
					: again("Weekdays", { days });
			}) ||
			cut(/\b(?:every (?:other|alternate)|(?:on )?alternate) (day|week|month|year)s?\b/i, (m) =>
				custom(2, every[m[1].toLowerCase()]),
			) ||
			cut(/\b(?:every fortnight|fortnightly|bi-?weekly)\b/i, () =>
				custom(2, "Weekly"),
			) ||
			cut(
				new RegExp(`\\bevery\\s+${count}\\s+(day|week|month|year)s\\b`, "i"),
				(m) => custom(amount(m[1]), every[m[2].toLowerCase()]),
			) ||
			cut(/\b(?:every|each) (day|week|month|year)\b|\b(every)day\b/i, (m) =>
				again(every[(m[1] || "day").toLowerCase()]),
			) ||
			cut(new RegExp(`\\b(daily|weekly|monthly|yearly)${stop}`, "i"), (m) =>
				again(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()),
			);
		// "In 2 hours", "2 hours later".
		const hours = `(?:(half an)|${count})\\s+(hour|hr|minute|min)s?`;
		const soon = (m: string[]) => {
			const n = m[1] ? 0.5 : amount(m[2]);
			const at =
				mins(now.slice(11, 16)) + Math.round(n * (/^h/i.test(m[3]) ? 60 : 1));
			x.start = add(today, Math.floor(at / 1440));
			x.time = clock(at);
			return true;
		};
		cut(new RegExp(`\\b(?:in|after)\\s+${hours}(?:\\s+from\\s+now)?\\b`, "i"), soon) ||
			cut(new RegExp(`\\b${hours}\\s+(?:later|from\\s+now)\\b`, "i"), soon);
	}

	// Which days.
	const due = (d: Span) => {
		if (kind === "task") x.due = d.last;
		else if (kind === "event") x.start = d.first;
		else x.end = d.last;
	};
	const on = (d: Span) => {
		if (kind === "goal" || (d.broad && kind === "project")) x.end = d.last;
		else if (d.broad && kind === "task") x.due = d.last;
		else {
			x.start = d.first;
			sameDay = !!d.today;
		}
	};
	if (x.repeat !== "Never")
		cut(new RegExp(`\\b(?:until|till)\\s+(${relaxed})${edge}`, "i"), (m) => {
			const d = when(m[1], today, true);
			if (!d) return false;
			x.until = d.last;
			return true;
		});
	const span = (a?: Span, b?: Span) => {
		if (!a || !b) return false;
		let last = b.last;
		if (last < a.first && !/20\d\d/.test(s))
			last = coming(+last.slice(5, 7), +last.slice(8), a.first);
		if (!last || last < a.first) return false;
		x.start = a.first;
		if (kind === "task") x.due = last;
		else x.end = last;
		return true;
	};
	const ranged =
		x.repeat === "Never" &&
		!x.start &&
		(cut(
			new RegExp(
				`\\b(?:(?:from|between|on)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|and|till|until|–|-)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${months})(\\s+20\\d\\d)?${edge}`,
				"i",
			),
			(m) => {
				const b = when(`${m[2]} ${m[3]}${m[4] || ""}`, today, false);
				const a =
					b &&
					one(exact(+b.first.slice(0, 4), +b.first.slice(5, 7), +m[1]));
				return span(a, b);
			},
		) ||
			cut(
				new RegExp(
					`\\b(?:(?:from|between)\\s+)?(${single})\\s*(?:to|and|till|until|–|-)\\s*(${single})${edge}`,
					"i",
				),
				(m) => span(when(m[1], today, false), when(m[2], today, false)),
			));
	if (!ranged) {
		// "Within 2 weeks" is a deadline.
		cut(
			new RegExp(
				`\\b(?:due\\s+)?(?:within(?:\\s+the)?(?:\\s+(?:next|coming))?|(?:in|over)\\s+the\\s+(?:next|coming))\\s+${count}\\s+${units}${edge}`,
				"i",
			),
			(m) => {
				due({ first: today, last: shift(today, amount(m[1]), m[2]) });
				return true;
			},
		);
		// These hold a "from" or "before" of their own, so they are read first.
		// "For 2 weeks from Monday" is a length, not a date.
		cut(
			new RegExp(
				`(?<![\\w/-])(?:(for)\\s+(?!the\\b)|(by|before|due(?:\\s+(?:on|by))?)\\s+|(?:on|starting)\\s+)?(${plain([[counted, () => undefined]])}|${count.replace(/\((?!\?)/g, "(?:")}\\s+${units.replace(/\((?!\?)/g, "(?:")}\\s+from\\s+(?:now|today))${edge}`,
				"i",
			),
			(m) => {
				if (m[1] && !/from\s+(?:now|today)$/i.test(m[3])) return false;
				const d = when(m[3], today, false);
				if (!d) return false;
				if (m[2]) due(d);
				else on(d);
				return true;
			},
		);
		cut(
			new RegExp(
				`\\b(?:by|before|due(?:\\s+(?:on|by|in))?|deadline(?:\\s+(?:is|on))?)\\s+(${relaxed})${edge}`,
				"i",
			),
			(m) => {
				const d = when(m[1], today, true);
				if (!d) return false;
				due(d);
				return true;
			},
		);
		const begin = (m: string[], loose: boolean) => {
			const d = when(m[1], today, loose);
			if (!d) return false;
			if (/^(?:from|start(?:ing|s))\b/i.test(m[0])) x.start = d.first;
			else on(d);
			return true;
		};
		// "After Friday" starts on the next day.
		if (!x.start && kind !== "goal")
			cut(
				new RegExp(
					`(?<!\\b(?:day|week|month|year)s?\\s+|\\blook(?:s|ing|ed)?\\s+)\\bafter\\s+(${single})${edge}`,
					"i",
				),
				(m) => {
					const d = when(m[1], today, false);
					if (!d) return false;
					x.start = add(d.last, 1);
					return true;
				},
			);
		if (!x.start)
			cut(
				new RegExp(
					`\\b(?:on|from|in|starting(?:\\s+(?:on|from|in))?|starts(?:\\s+on)?)\\s+(${relaxed})${edge}`,
					"i",
				),
				(m) => begin(m, true),
			) ||
				// A second, bare date is only read when nothing was dated yet.
				(!(kind === "goal" ? x.end : x.due) &&
					cut(
						new RegExp(`(?<![\\w/])(?:(?:for|around(?=\\s+(?:the\\s+)?\\d))\\s+)?(${strict})${edge}`, "i"),
						(m) => begin(m, false),
					));
	}

	if (timed) {
		// Part of the day, used on its own or to settle "at 8".
		let part = "";
		cut(
			new RegExp(
				`(?:(?<=${gap}\\s*)|\\b(?:in the|at)\\s+)(morning|afternoon|evening|night)\\b`,
				"i",
			),
			(m) => {
				part = m[1].toLowerCase();
				return true;
			},
		);
		const late =
			/^(?:afternoon|evening|night)$/.test(part) ||
			(!part && /\b(?:dinner|party|movie|drinks|concert)\b/i.test(s));
		const mark = "([ap])\\.?\\s?m\\b\\.?";
		const hour = "(\\d{1,2})(?:[:.](\\d{2}))?";
		/** Minutes after midnight, or -1 if it is not a time. */
		const at = (h: string, m = "", ap = "") => {
			let n = +h;
			if (+(m || 0) > 59 || n > 23 || (ap && (n < 1 || n > 12))) return -1;
			if (ap) n = (n % 12) + (/p/i.test(ap) ? 12 : 0);
			else if (h.length === 1 || n === 10 || n === 11 || n === 12) {
				if (part === "night" && n === 12) n = 0;
				else if (n > 0 && n < 12 && (late || (!part && n < 7))) n += 12;
			}
			return n * 60 + +(m || 0);
		};
		let by = false;
		const place = (n: number, length = 0) => {
			if (n < 0) return false;
			x.time = clock(n);
			if (length) x.minutes = length;
			return true;
		};
		if (!x.time)
			cut(
				new RegExp(
					`(?<![\\w:/.])(?:(from|between|at)\\s+)?${hour}\\s*(?:${mark})?\\s*(?:to|till|until|and|–|-)\\s*${hour}\\s*(?:${mark}|${stop})(?![\\w:])`,
					"i",
				),
				(m) => {
					// Without am, pm or minutes it could be any two numbers.
					if (!m[1] && !m[4] && !m[7] && !(m[3] && m[6])) return false;
					const b = at(m[5], m[6], m[7]);
					let a = at(m[2], m[3], m[4] || m[7]);
					// "11 to 1 pm" starts in the morning.
					if (!m[4] && m[7] && a >= b) a -= 720;
					if (a < 0 || b < 0) return false;
					let length = b - a;
					if (length <= 0 && !m[7] && b < 720 && b + 720 > a) length += 720;
					else if (length <= 0) length += 1440;
					return place(a, length);
				},
			) ||
				cut(
					new RegExp(
						`(?<![\\w:/.])(?:(by|before)\\s+|(?:at|from|around|@)\\s*)?(?:${hour}\\s*${mark}|(\\d{1,2}):(\\d{2}))(?![\\w:])`,
						"i",
					),
					(m) => {
						by = !!m[1];
						return m[2] ? place(at(m[2], m[3], m[4])) : place(at(m[5], m[6]));
					},
				) ||
				cut(
					/\b(?:(by|before)\s+|(?:at|around)\s+)?(noon|midday|midnight)\b/i,
					(m) => {
						by = !!m[1];
						return place(/midnight/i.test(m[2]) ? 0 : 720);
					},
				) ||
				cut(
					new RegExp(
						`(?:\\b(by|before|at|around)\\s+|@\\s*)${hour}(?:\\s*o['’]?clock)?${stop}`,
						"i",
					),
					(m) => {
						by = /^b/i.test(m[1] || "");
						return place(at(m[2], m[3]));
					},
				);
		if (!x.time && part)
			x.time = { morning: "09:00", afternoon: "14:00", evening: "18:00" }[
				part
			] ?? "20:00";
		if (kind === "task" || x.time)
			cut(
				/\bfor (?:(half an hour)|(an|one|\d{1,3}(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)(?: (?:and )?(\d{1,2}) ?(?:minutes?|mins?|m))?)\b/i,
				(m) => {
					const n = m[1]
						? 30
						: Math.round(
								(/^[ao]/i.test(m[2]) ? 1 : +m[2]) * (/^h/i.test(m[3]) ? 60 : 1),
							) + +(m[4] || 0);
					if (!n) return false;
					x.minutes = n;
					return true;
				},
			);
		cut(
			/(?:\bwith\s+)?\b(low|medium|high|urgent|top) priority\b|\bpriority:? (low|medium|high|urgent)\b|^(urgent)\s*[:,-]|[,\s]\s*(urgent)(?=\s*[¦,.!\s]*$)/i,
			(m) => {
				const p = (m[1] || m[2] || m[3] || m[4]).toLowerCase();
				if (kind !== "task") return false;
				x.priority = p === "top" ? "Urgent" : p[0].toUpperCase() + p.slice(1);
				return true;
			},
		);

		// Fill in the day the words imply.
		const passed = !!x.time && x.time <= now.slice(11, 16);
		if (by && kind === "task" && !x.due) {
			x.due = x.start || add(today, passed ? 1 : 0);
			x.start = "";
		}
		const first = add(today, passed ? 1 : 0);
		if (x.repeat !== "Never" && !x.start) {
			x.start = first;
			if (x.days.length)
				while (!x.days.includes(weekday(x.start))) x.start = add(x.start, 1);
		} else if (x.days.length)
			while (!x.days.includes(weekday(x.start))) x.start = add(x.start, 1);
		else if (x.time && !x.start && !x.due) x.start = first;
		else if (sameDay && passed) x.start = add(x.start, 7);
		if (x.repeat === "Weekly") x.days = [];
		if (x.until && x.until < x.start) x.until = "";
		// A deadline holds no time in Play, so the time becomes a reminder.
		if (x.time && !x.start) {
			x.remind = `${x.due}T${x.time}`;
			x.time = "";
		} else if (reminder && x.time && kind === "task")
			x.remind = `${x.start}T${x.time}`;
		if (kind === "event") {
			if (!x.start) {
				if (!chosen && !sort) return understand(text, now, "task");
				x.start = today;
			}
			if (x.time && x.end) {
				// One block a day cannot also be a range, so it runs to the last day.
				x.minutes ||= 60;
				const nights = (Date.parse(x.end) - Date.parse(x.start)) / 60000;
				x.minutes += nights;
				x.end = "";
			}
		}
	}

	x.title =
		quoted ||
		s
			.replace(new RegExp(`(?:\\s(?:on|at|by|due|and|from|during|sometime))?\\s*${gap}`, "gi"), gap)
			.replace(new RegExp(`(?:\\s*[,;]?\\s*${gap}\\s*)+(?=[,;.!?])`, "g"), "")
			.replaceAll(gap, " ")
			.replace(/\s+/g, " ")
			.replace(/^[\s,;:.–-]+|[\s,;:.–-]+$/g, "")
			.replace(reminder ? /^to\s+/i : /^$/, "")
			.replace(/^./u, (a) => a.toUpperCase());
	return x;
}

/** The record to save. It has the same shape the editors write. */
export function record(p: Plan, today: string): Item | Doc<"goal"> {
	const start =
		p.start || (p.end && p.end < today ? p.end : today);
	if (p.sort === "goal")
		return make("goal", today, { title: p.title, start, end: p.end });
	const x = { ...fresh(p.sort, today), title: p.title };
	if (p.sort === "project") return { ...x, start, end: p.end };
	return {
		...x,
		start: p.start,
		end: p.end,
		due: p.due,
		time: p.time,
		minutes: p.minutes || x.minutes,
		estimate: p.minutes || x.estimate,
		remind: p.remind,
		priority: p.priority,
		repeat: p.repeat,
		interval: p.interval,
		unit: p.unit,
		days: p.days,
		until: p.until,
	};
}
