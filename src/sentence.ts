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
	"jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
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
const amount = (s: string) =>
	/^an?$/i.test(s)
		? 1
		: /^(?:one|two|three|four|five|six|seven|eight|nine|ten)$/i.test(s)
			? "one two three four five six seven eight nine ten"
					.split(" ")
					.indexOf(s.toLowerCase()) + 1
			: Number(s);
const count = "(\\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten)";

// Every way to write a date, with how to read it.
const forms: [string, (m: string[], today: string) => Span | undefined][] = [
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
	["tom+or+ow|tmrw|tmr", (_, t) => one(add(t, 1))],
	["today", (_, t) => one(t)],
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
		"this\\s+(week|month|year)",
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
		`in\\s+${count}\\s+(day|week|month|year)s?`,
		(m, t) => {
			const n = amount(m[1]);
			if (/day|week/i.test(m[2]))
				return one(add(t, n * (/week/i.test(m[2]) ? 7 : 1)));
			const first = month(t, n * (/year/i.test(m[2]) ? 12 : 1));
			const d = add(first, +t.slice(8) - 1);
			return one(d > lastOf(first) ? lastOf(first) : d);
		},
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
function when(s: string, today: string, loose: boolean) {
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
		const units: Record<string, string> = {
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
			cut(/\bevery other (day|week|month|year)\b/i, (m) =>
				custom(2, units[m[1].toLowerCase()]),
			) ||
			cut(
				new RegExp(`\\bevery\\s+${count}\\s+(day|week|month|year)s\\b`, "i"),
				(m) => custom(amount(m[1]), units[m[2].toLowerCase()]),
			) ||
			cut(/\b(?:every|each) (day|week|month|year)\b|\b(every)day\b/i, (m) =>
				again(units[(m[1] || "day").toLowerCase()]),
			) ||
			cut(new RegExp(`\\b(daily|weekly|monthly|yearly)${stop}`, "i"), (m) =>
				again(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()),
			);
		// "In 2 hours".
		cut(
			new RegExp(
				`\\bin\\s+(?:(half an)|${count})\\s+(hour|hr|minute|min)s?\\b`,
				"i",
			),
			(m) => {
				const n = m[1] ? 0.5 : amount(m[2]);
				const at =
					mins(now.slice(11, 16)) + Math.round(n * (/^h/i.test(m[3]) ? 60 : 1));
				x.start = add(today, Math.floor(at / 1440));
				x.time = clock(at);
				return true;
			},
		);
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
					`\\b(?:(?:from|between)\\s+)?(${strict})\\s*(?:to|and|till|until|–|-)\\s*(${strict})${edge}`,
					"i",
				),
				(m) => span(when(m[1], today, false), when(m[2], today, false)),
			));
	if (!ranged) {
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
			if (/^(?:from|start)/i.test(m[0])) x.start = d.first;
			else on(d);
			return true;
		};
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
						new RegExp(`(?<![\\w/])(?:for\\s+)?(${strict})${edge}`, "i"),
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
			.replace(new RegExp(`(?:\\s(?:on|at|by|due|and|from))?\\s*${gap}`, "gi"), gap)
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
