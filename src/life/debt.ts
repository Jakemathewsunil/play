import { add, day, iso } from "../product";
import { digits, units } from "./money";
// Debts are saved as debtor/ and debt/ records. The cloud checks their exact
// fields in migration 0007, so a new field needs a new migration first.
export type Debtor = { id: string; title: string; created: string };
export type Move = "owes" | "paid";
export type Debt = {
	id: string;
	person: string;
	/** Who did it: "me", or "them" for the person this entry is about. */
	by: "me" | "them";
	move: Move;
	amount: string;
	currency: string;
	date: string;
	title: string;
	/** What was typed, word for word. */
	text: string;
	created: string;
};
/** What an entry adds to the balance. Above zero means they owe me. */
export function effect(x: Pick<Debt, "by" | "move" | "amount" | "currency">) {
	const n = units(x.amount, x.currency);
	// They owe me, or I paid them: they owe me more. The other two are the reverse.
	return (x.move === "owes") === (x.by === "them") ? n : -n;
}
export const balance = (list: Debt[]) =>
	list.reduce((n, x) => n + effect(x), 0n);
export function book(v: Map<string, string>, currency: string) {
	const people: Debtor[] = [],
		entries: Debt[] = [];
	for (const [id, s] of v) {
		if (id.startsWith("debtor/")) people.push(JSON.parse(s));
		else if (id.startsWith("debt/")) entries.push(JSON.parse(s));
	}
	return people
		.map((p) => {
			const list = entries
				.filter((x) => x.person === p.id && x.currency === currency)
				.sort(
					(a, b) =>
						a.date.localeCompare(b.date) || a.created.localeCompare(b.created),
				);
			return { p, list, total: balance(list) };
		})
		.sort((a, b) => a.p.title.localeCompare(b.p.title));
}
export type Reading = {
	amount?: string;
	by?: Debt["by"];
	move?: Move;
	date: string;
	title: string;
	/** Why it cannot be saved as it is. */
	problem?: string;
};
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const scale: Record<string, number> = {
	k: 3,
	thousand: 3,
	lakh: 5,
	lakhs: 5,
	lac: 5,
	crore: 7,
	crores: 7,
};
const number =
	/(?<![\w.])(?:₹|\$|€|£|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k|thousand|lakhs?|lac|crores?)?(?:\s*(?:(?:rs|inr|rupees?|bucks)\b\.?|\/-))?(?!\w)/gi;
/** "1.5" and 3 become "1500", without going through a rounded number. */
function shift(s: string, n: number) {
	const [whole, part = ""] = s.replaceAll(",", "").split(".");
	const all = whole + part.padEnd(n, "0"),
		at = whole.length + n;
	const left = all.slice(0, at).replace(/^0+(?=\d)/, "") || "0",
		right = all.slice(at).replace(/0+$/, "");
	return right ? `${left}.${right}` : left;
}
function when(text: string, today: string): [string, string] {
	const cut = (m: RegExpExecArray) =>
		`${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
	let m = /\b(?:(today)|(yesterday)|(\d{1,3}) days? ago)\b/i.exec(text);
	if (m) return [add(today, m[1] ? 0 : m[2] ? -1 : -Number(m[3])), cut(m)];
	const name =
		"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
	m =
		new RegExp(`\\b(?:on )?(\\d{1,2})(?:st|nd|rd|th)? ${name}\\b`, "i").exec(
			text,
		) ??
		new RegExp(
			`\\b(?:on )?${name} (\\d{1,2})(?:st|nd|rd|th)?(?![\\d,.])\\b`,
			"i",
		).exec(text);
	if (!m) return [today, text];
	const first = /\d/.test(m[1]),
		n = months.indexOf((first ? m[2] : m[1]).toLowerCase().slice(0, 3)) + 1,
		d = Number(first ? m[1] : m[2]);
	const make = (y: number) => {
		const s = `${y}-${String(n).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
		return !Number.isNaN(+day(s)) && iso(day(s)) === s ? s : "";
	};
	const year = Number(today.slice(0, 4));
	const s = make(year);
	// Money that has already moved, so a later date means last year.
	const date = s > today ? make(year - 1) : s;
	return date ? [date, cut(m)] : [today, text];
}
const safe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Reads one sentence about money between me and `name`. */
export function readDebt(
	text: string,
	name: string,
	today: string,
	currency: string,
): Reading {
	const [date, rest] = when(text, today);
	const out: Reading = { date, title: "" };
	const all = [...rest.matchAll(number)];
	// In "500 for 2 tickets" the 2 is a count, not money.
	const money = all.filter(
		(m) =>
			!(
				/\bfor\s*$/i.test(rest.slice(0, m.index)) &&
				/^\d+$/.test(m[0].trim()) &&
				/^\s*\p{L}/u.test(rest.slice(m.index + m[0].length))
			),
	);
	const found = money.length ? money : all;
	if (found.length > 1) out.problem = "Type one amount at a time.";
	else if (!found.length) out.problem = "Add an amount, like 500.";
	else {
		const amount = shift(
			found[0][1],
			scale[(found[0][2] ?? "").toLowerCase()] ?? 0,
		);
		const part = amount.split(".")[1] ?? "";
		if (amount.split(".")[0].length > 12) out.problem = "That amount is too large.";
		else if (part.length > digits(currency))
			out.problem = `Use up to ${digits(currency)} decimal places.`;
		else if (!/[1-9]/.test(amount))
			out.problem = "Enter an amount greater than zero.";
		else out.amount = amount;
	}
	// Turn everyone into ME or THEM, then read who did what.
	const first = name.trim().split(/\s+/)[0];
	const who = (s: string) =>
		s
			.replace(
				new RegExp(
					`(?<![\\p{L}\\p{N}])(?:${safe(name.trim())}|${safe(first)})(?![\\p{L}\\p{N}])`,
					"giu",
				),
				" THEM ",
			)
			.replace(/\b(?:he|she|they|him|her|them)\b/gi, " THEM ")
			.replace(/\b(?:i|me|we|us)\b/gi, " ME ");
	const used = found[0];
	const left = used
		? `${rest.slice(0, used.index)} ${rest.slice(used.index + used[0].length)}`
		: rest;
	let s = who(left.replaceAll("’", "'"));
	const no = /\b(?:not|never|no|\w+n't|didnt|hasnt|doesnt|dont|havent)\b/i.test(s);
	// "has to pay me" and "will give me" are still owed, not paid.
	s = s.replace(
		/\b(?:needs? to|has to|have to|had to|must|should|will|supposed to|going to|got to)\s+(?:(?:still|also|now)\s+)?(?:pay|give|return|send|repay)\b/i,
		"owes",
	);
	const verb =
		/\b(?:(owe[sd]?|borrow(?:s|ed)?|took|takes?)|(pa(?:y|ys|id)|repa(?:y|ys|id)|ga?ve|gives?|len[dt]|lends|loaned|sen[dt]|sends|return(?:s|ed)?|transferred|settled)|(got|gets?|received?|receives|collected))\b/i.exec(
			s,
		);
	if (verb && !no) {
		const before = s.slice(0, verb.index),
			after = s.slice(verb.index + verb[0].length);
		const actor = before.match(/\b(?:ME|THEM)\b/g)?.at(-1),
			other = /\b(?:ME|THEM)\b/.exec(after)?.[0];
		// Without a subject, the person it was done to tells who did it.
		const subject = actor ?? (other && (other === "ME" ? "THEM" : "ME"));
		const word = verb[0].toLowerCase();
		let by = subject;
		if (!by && /^(?:borrow|len|loan)|^owe$/.test(word)) by = "ME";
		if (!by && /^owes$/.test(word)) by = "THEM";
		// "I got 300 from them" means they paid me.
		if (verb[3]) by = by === "THEM" ? "ME" : "THEM";
		if (by) {
			out.by = by === "ME" ? "me" : "them";
			out.move = verb[1] ? "owes" : "paid";
		}
	}
	// "for dinner" is the reason. "for me" is not.
	const why = /\bfor\s+(?!ME\b|THEM\b)(.+)$/.exec(s.replace(/\s+/g, " "))?.[1];
	out.title = (why ?? "")
		.replace(/\b(?:ME|THEM)\b/g, " ")
		.replace(/\s+/g, " ")
		.replace(/[\s.,]+$/, "")
		.trim()
		.slice(0, 120);
	return out;
}
