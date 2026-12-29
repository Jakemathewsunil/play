import { add, day, diff, month } from "../product";
import { type Life, make } from "./model";
const scales = new Map<string, number>();
export function digits(code: string) {
	if (!scales.has(code))
		scales.set(
			code,
			new Intl.NumberFormat("en", {
				style: "currency",
				currency: code,
			}).resolvedOptions().maximumFractionDigits ?? 2,
		);
	return scales.get(code) ?? 2;
}
export function units(s: string, code: string) {
	const n = digits(code);
	const [whole, fraction = ""] = s.split(".");
	if (!/^\d{1,14}(\.\d{1,4})?$/.test(s) || fraction.length > n)
		throw Error(`Use a nonnegative amount with up to ${n} decimal places.`);
	return BigInt(whole + fraction.padEnd(n, "0"));
}
export function decimal(value: bigint, code: string) {
	const n = digits(code),
		s = (value < 0n ? -value : value).toString().padStart(n + 1, "0");
	return (value < 0n ? "-" : "") + (n ? `${s.slice(0, -n)}.${s.slice(-n)}` : s);
}
export const fmt = (n: bigint, code: string) => `${code} ${decimal(n, code)}`;
export const sum = (xs: Life[]) =>
	xs.reduce((n, x) => n + units(x.amount, x.currency), 0n);
export const ratio = (x: bigint, y: bigint) =>
	y ? `${String((x * 100n + y / 2n) / y)}%` : "—";
export function ledger(list: Life[], code: string, start: string, end: string) {
	const entries = list.filter(
		(x) =>
			x.currency === code &&
			(x.kind === "transaction" ||
				(x.kind === "payment" && x.status === "Paid")) &&
			x.date >= start &&
			x.date <= end,
	);
	const income = sum(entries.filter((x) => x.flow === "Income")),
		expenses = entries.filter((x) => x.flow !== "Income"),
		expense = sum(expenses);
	const categories = new Map<string, bigint>();
	for (const x of expenses)
		categories.set(
			x.category,
			(categories.get(x.category) || 0n) + units(x.amount, code),
		);
	return { income, expense, net: income - expense, categories, entries };
}
export function monthly(list: Life[], code: string, d: string) {
	const first = month(d),
		last = add(month(first, 1), -1);
	const data = ledger(list, code, first, last);
	const budgets = list.filter(
		(x) =>
			x.kind === "budget" && x.currency === code && month(x.date) === first,
	);
	const overall = budgets.find((x) => !x.category);
	const budget = overall ? units(overall.amount, code) : sum(budgets);
	const saved = sum(
		list.filter(
			(x) =>
				x.kind === "contribution" &&
				x.currency === code &&
				x.date >= first &&
				x.date <= last,
		),
	);
	return { ...data, budget, budgets, remaining: budget - data.expense, saved };
}
export const cycles: Record<string, number> = {
	Monthly: 12,
	Weekly: 52,
	Fortnightly: 26,
	Quarterly: 4,
	"Half-yearly": 2,
	Yearly: 1,
};
export function equivalents(t: Life) {
	const annual = units(t.amount, t.currency) * BigInt(cycles[t.cycle]);
	return { annual, monthly: (annual + 6n) / 12n };
}
export function occurrences(x: Life, a: string, b: string) {
	if (x.date > b || x.status !== "Active") return [];
	if (x.cycle === "Once") return x.date >= a ? [x.date] : [];
	const days = x.cycle === "Weekly" ? 7 : x.cycle === "Fortnightly" ? 14 : 0;
	const list: string[] = [];
	const interval = 12 / cycles[x.cycle];
	for (
		let i = days ? Math.max(0, Math.ceil(diff(a, x.date) / days)) : 0;
		;
		i++
	) {
		let date: string;
		if (days) date = add(x.date, i * days);
		else {
			const start = month(x.date, i * interval);
			if (start > b) break;
			const last = day(add(month(start, 1), -1)).getUTCDate();
			date = add(start, Math.min(last, day(x.date).getUTCDate()) - 1);
		}
		if (date > b) break;
		if (date >= a) list.push(date);
	}
	return list;
}
export const paymentID = (bill: Life, date: string) =>
	`payment/${bill.id.split("/")[1]}/${date}`;
export function payment(bill: Life, due: string, date: string) {
	return make("payment", date, {
		id: paymentID(bill, due),
		title: bill.title,
		due,
		bill: bill.id,
		category: bill.category,
		currency: bill.currency,
		amount: bill.amount,
		method: "Bank transfer",
	});
}
export function bills(list: Life[], a: string, b: string) {
	const byID = new Map(list.map((x) => [x.id, x]));
	return list
		.filter((x) => x.kind === "bill")
		.flatMap((bill) =>
			occurrences(bill, a, b).map((date) => ({
				bill,
				date,
				paid: byID.get(paymentID(bill, date)),
			})),
		)
		.sort((x, y) => x.date.localeCompare(y.date));
}
export function validate(x: Life, list: Life[]) {
	if (!x.title.trim()) throw Error("Enter a name.");
	if (x.kind === "trip" && x.end < x.date)
		throw Error("End date must follow the start.");
	if (x.kind === "activity") {
		const trip = list.find((y) => y.id === x.trip);
		if (!trip || x.date < trip.date || x.date > trip.end)
			throw Error("Choose a date within the trip.");
	}
	if (
		x.kind === "trip" &&
		list.some(
			(y) =>
				y.kind === "activity" &&
				y.trip === x.id &&
				(y.date < x.date || y.date > x.end),
		)
	)
		throw Error("Move activities inside the new dates first.");
	if (x.amount !== undefined && units(x.amount, x.currency) <= 0n)
		throw Error("Enter an amount greater than zero.");
	if (x.cost) units(x.cost, x.currency);
	if (
		x.kind === "budget" &&
		list.some(
			(y) =>
				y.kind === "budget" &&
				y.id !== x.id &&
				y.currency === x.currency &&
				month(y.date) === month(x.date) &&
				x.category === y.category,
		)
	)
		throw Error("Edit the existing budget for this month and category.");
	if (
		x.kind === "transaction" &&
		x.reference &&
		list.some(
			(y) =>
				y.kind === "transaction" &&
				y.id !== x.id &&
				y.reference === x.reference,
		)
	)
		throw Error("This import reference already exists.");
	if (x.url && !/^https?:\/\//i.test(x.url))
		throw Error("Use an HTTP or HTTPS link.");
}
