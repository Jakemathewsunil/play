import { make, type Life, schema } from "./model";
import { decimal, units } from "./money";
import { day, iso } from "../product";
export function parseCSV(source: string) {
	const lines: string[][] = [];
	let row: string[] = [],
		value = "",
		quoted = false,
		closed = false;
	const s = `${source.replace(/^\uFEFF/, "")}\n`;
	for (let i = 0; i < s.length; i++) {
		const char = s[i];
		if (quoted) {
			if (char !== '"') value += char;
			else if (s[i + 1] === '"') {
				value += '"';
				i++;
			} else {
				quoted = false;
				closed = true;
			}
		} else if (char === "," || char === "\r" || char === "\n") {
			row.push(value.trim());
			value = "";
			closed = false;
			if (char !== ",") {
				if (row.some(Boolean)) lines.push(row);
				row = [];
			}
		} else if (char === '"' && !value && !closed) quoted = true;
		else if (closed || char === '"') throw Error("Invalid quoting in CSV.");
		else value += char;
	}
	if (quoted || lines.length < 2)
		throw Error("Include a header and at least one complete CSV row.");
	return lines;
}
export const columns = [
	"Date",
	"Amount",
	"Type",
	"Category",
	"Description",
	"Method",
	"Merchant",
	"Tags",
	"Reference",
];
export type Options = {
	format: string;
	separator: string;
	income: string;
	expense: string;
	map: number[];
};
export function defaults(head: string[]): Options {
	return {
		format: "YYYY-MM-DD",
		separator: ".",
		income: "Income",
		expense: "Expense",
		map: columns.map((k) =>
			head.findIndex((x) => x.toLowerCase() === k.toLowerCase()),
		),
	};
}
export function parseDate(raw: string, format: string) {
	const parts = raw.split(/[-/.]/);
	if (parts.length !== 3 || parts.some((x) => !/^\d+$/.test(x)))
		throw Error("Invalid date");
	const [y, m, d] =
		format === "YYYY-MM-DD"
			? parts
			: format === "DD/MM/YYYY"
				? [parts[2], parts[1], parts[0]]
				: [parts[2], parts[0], parts[1]];
	const date = [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-");
	if (
		y.length !== 4 ||
		Number(y) < 1900 ||
		Number(y) > 2200 ||
		!Number.isFinite(+day(date)) ||
		iso(day(date)) !== date
	)
		throw Error("Invalid date");
	return date;
}
export const fingerprint = (x: Life) =>
	JSON.stringify([
		x.currency,
		x.date,
		x.flow || "Expense",
		units(x.amount, x.currency).toString(),
		x.title.toLowerCase(),
		(x.merchant || "").toLowerCase(),
	]);
export function preview(
	data: string[][],
	options: Options,
	list: Life[],
	code: string,
) {
	const seen = new Set<string>();
	for (const x of list)
		if (
			x.kind === "transaction" ||
			(x.kind === "payment" && x.status === "Paid")
		) {
			if (x.reference) seen.add(`ref:${x.reference}`);
			if (x.fingerprint) seen.add(x.fingerprint);
			seen.add(fingerprint(x));
		}
	return data.slice(1).map((row, i) => {
		try {
			if (row.length !== data[0].length) throw Error("Column count differs");
			const [
				raw,
				money,
				type,
				category,
				description,
				method,
				merchant,
				tags,
				reference,
			] = options.map.map((n) => row[n] || "");
			const date = parseDate(raw, options.format);
			const normalized =
				options.separator === ","
					? money.replaceAll(".", "_").replace(",", ".").replaceAll("_", ",")
					: money;
			if (
				!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?$/.test(
					normalized,
				)
			)
				throw Error("Invalid amount");
			const n = units(
				normalized.replaceAll(",", "").replace(/^[+-]/, ""),
				code,
			);
			if (!n) throw Error("Zero amount");
			const flow =
				options.map[2] === -1
					? normalized.startsWith("-")
						? "Expense"
						: "Income"
					: type.toLowerCase() === options.income.toLowerCase()
						? "Income"
						: type.toLowerCase() === options.expense.toLowerCase()
							? "Expense"
							: "";
			if (
				!flow ||
				options.income.toLowerCase() === options.expense.toLowerCase()
			)
				throw Error("Check type mapping");
			const pay = schema.transaction.method
				.split("|")
				.find((v) => v.toLowerCase() === (method || "Cash").toLowerCase());
			if (!pay) throw Error("Unknown payment method");
			const x = make("transaction", date, {
				title: description || merchant || flow,
				category,
				flow,
				method: pay,
				merchant,
				tags,
				reference,
				currency: code,
				amount: decimal(n, code),
			});
			if (x.title.length > 200 || row.some((s) => s.length > 2000))
				throw Error("Field too long");
			x.fingerprint = fingerprint(x);
			if (
				seen.has(x.fingerprint) ||
				(reference && seen.has(`ref:${reference}`))
			)
				throw Error("Duplicate");
			seen.add(x.fingerprint);
			if (reference) seen.add(`ref:${reference}`);
			return { row: i + 2, x, error: "" };
		} catch (e) {
			return { row: i + 2, x: null, error: (e as Error).message };
		}
	});
}
