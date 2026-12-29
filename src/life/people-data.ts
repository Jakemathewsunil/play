import { parseCSV, parseDate } from "./csv";
import { type Life, make } from "./model";
// The first name in each pair is the CSV heading, the second is where Play keeps it.
const fields = [
	["Name", "title"],
	["Relationship", "category"],
	["Birthday", "birthday"],
	["Anniversary", "anniversary"],
	["Phone", "phone"],
	["Email", "email"],
	["Address", "address"],
	["Preferences", "preferences"],
	["Next contact", "next"],
	["Notes", "notes"],
] as const;
export const peopleColumns = fields.map(([name]) => name);
const cell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
const same = (s: string) => s.trim().toLowerCase();
export function peopleCSV(list: Life[]) {
	const lines = list
		.filter((x) => x.kind === "person")
		.sort((a, b) => a.title.localeCompare(b.title))
		.map((x) => fields.map(([, key]) => cell(x[key] || "")).join(","));
	// The mark at the start lets Excel read accents and other alphabets.
	return `\uFEFF${[peopleColumns.join(","), ...lines].join("\r\n")}\r\n`;
}
export function readPeople(source: string, list: Life[], today: string) {
	const data = parseCSV(source);
	const head = data[0].map(same);
	const at = fields.map(([name]) => head.indexOf(same(name)));
	if (at[0] < 0)
		throw Error(
			"This file has no Name column. Use the prompt above to put it into Play's format.",
		);
	const ignored = data[0].filter((name, i) => name && !at.includes(i));
	const known = new Set(
		list.filter((x) => x.kind === "person").map((x) => same(x.title)),
	);
	const seen = new Set<string>();
	const entries = data.slice(1).map((row, i) => {
		const name = row[at[0]] || "";
		try {
			if (row.length !== head.length)
				throw Error("The number of columns does not match the header");
			if (!name) throw Error("Name is missing");
			if (known.has(same(name))) throw Error("Already in People");
			if (seen.has(same(name))) throw Error("Same name twice in this file");
			const x = make("person", today);
			fields.forEach(([label, key], n) => {
				let value = row[at[n]] || "";
				if (value.length > (key === "notes" ? 10000 : 200))
					throw Error(`${label} is too long`);
				if (value && ["birthday", "anniversary", "next"].includes(key))
					try {
						value = parseDate(value, "YYYY-MM-DD");
					} catch {
						throw Error(`${label} must be a real date like 1998-04-23`);
					}
				if (key === "email" && value && !/^[^\s@]+@[^\s@]+$/.test(value))
					throw Error("Email is not a valid address");
				x[key] = value;
			});
			seen.add(same(name));
			return { row: i + 2, name, x, error: "" };
		} catch (e) {
			return { row: i + 2, name, x: null, error: (e as Error).message };
		}
	});
	return { entries, ignored };
}
export const peoplePrompt = `Convert my contact list into a CSV file that my app, Play, can import. My list is attached or pasted with this message. It may be messy, unsorted or use different column names. Work out what each piece of information is and put it in the right column.

Use exactly this header row, in this order:
${peopleColumns.join(",")}

What goes in each column:
- Name: the person's full name. Required.
- Relationship: how I know them, such as Friend, Sister, Colleague or Client.
- Birthday: a date written as YYYY-MM-DD.
- Anniversary: a date written as YYYY-MM-DD.
- Phone: the phone number, with the country code if my list has it. If there are several, separate them with " / ".
- Email: one email address only. Put any others in Notes.
- Address: the full address on one line.
- Preferences: likes, dislikes, favourite things, sizes, allergies and gift hints.
- Next contact: the date I plan to contact them next, written as YYYY-MM-DD.
- Notes: anything useful that does not fit another column.

Rules:
1. One row per person. If someone clearly appears more than once, merge them. If two different people share a name, add something to tell them apart, such as "Alex (work)".
2. Never guess or invent details. Leave a cell empty if the information is missing.
3. If a birthday or anniversary has a day and month but no year, use 1984 as the year.
4. If it is unclear whether a date is day first or month first, ask me before converting.
5. Every row must have exactly ${peopleColumns.length} columns. Keep the commas for empty cells.
6. Put double quotes around any value that contains a comma, a double quote or a line break. Write a double quote inside a value as two double quotes. Do not add spaces after the commas.
7. Keep every value under 200 characters, except Notes, which can be up to 10000.
8. Do not leave anyone out or shorten the list.

Example:
${peopleColumns.join(",")}
Sam Lee,Friend,1998-04-23,,+1 555 010 0199,sam@example.com,"12 Park Road, Springfield",Likes green tea,,Met at college

Give me the result as a downloadable .csv file saved as UTF-8. If you cannot make files, put only the CSV text in one code block so I can save it as people.csv. Do not include Sam Lee from the example.`;
const loose = (s: string) =>
	s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const written = (d: string) =>
	d &&
	new Date(`${d}T00:00:00Z`).toLocaleDateString("en", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
/** People whose card holds every searched word, in any order. */
export function findPeople(people: Life[], life: Life[], search: string) {
	const words = loose(search).split(/\s+/).filter(Boolean);
	if (!words.length) return [...people];
	const number = /^[\d\s()+.-]+$/.test(search) ? search.replace(/\D/g, "") : "";
	return people.filter((p) => {
		const text = loose(
			[
				...fields.map(([, key]) => p[key]),
				...[p.birthday, p.anniversary, p.next].map(written),
				...life
					.filter((x) => x.person === p.id)
					.flatMap((x) => [x.title, x.notes, x.location]),
			]
				.filter(Boolean)
				.join("\n"),
		);
		return (
			words.every((w) => text.includes(w)) ||
			// A phone number matches however it is spaced.
			(number.length > 2 && (p.phone || "").replace(/\D/g, "").includes(number))
		);
	});
}
