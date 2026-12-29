import { add, diff } from "../product";
import type { Context } from "../work";
export const schema = {
	meal: {
		date: "date",
		slot: "Breakfast|Lunch|Dinner|Snacks",
	},
	transaction: {
		date: "date",
		flow: "Expense|Income",
		amount: "money",
		currency: "currency",
		category: "text",
		method: "Cash|Card|UPI|Bank transfer",
		merchant: "text",
		tags: "text",
		reference: "text",
		fingerprint: "text",
	},
	payment: {
		bill: "bill",
		due: "date",
		date: "date",
		amount: "money",
		currency: "currency",
		category: "text",
		method: "Cash|Card|UPI|Bank transfer",
		status: "Paid|Voided",
	},
	budget: {
		date: "date",
		amount: "money",
		currency: "currency",
		category: "text",
	},
	saving: {
		amount: "money",
		currency: "currency",
		date: "date",
	},
	contribution: {
		saving: "saving",
		date: "date",
		amount: "money",
		currency: "currency",
	},
	bill: {
		amount: "money",
		currency: "currency",
		date: "date",
		cycle: "Once|Monthly|Weekly|Fortnightly|Quarterly|Half-yearly|Yearly",
		category: "text",
		status: "Active|Stopped",
	},
	subscription: {
		amount: "money",
		currency: "currency",
		date: "date",
		cycle: "Monthly|Weekly|Fortnightly|Quarterly|Half-yearly|Yearly",
		status: "Active|Paused|Cancelled",
	},
	trip: {
		destination: "required",
		date: "date",
		end: "date",
		status: "Planned|In progress|Completed|Cancelled",
		image: "image",
		bucket: "bucket",
	},
	activity: {
		trip: "trip",
		date: "date",
		time: "time",
		location: "text",
		status: "Planned|Completed",
	},
	pack: {
		trip: "trip",
		quantity: "number",
		category: "text",
		status: "Unpacked|Packed",
	},
	person: {
		image: "image",
		category: "text",
		birthday: "optional",
		anniversary: "optional",
		phone: "text",
		email: "email",
		address: "text",
		preferences: "text",
		next: "optional",
		goal: "goal",
	},
	contact: {
		person: "person",
		date: "date",
		channel: "required",
	},
	meetup: {
		person: "person",
		date: "date",
		time: "time",
		location: "text",
		status: "Planned|Completed|Cancelled",
		event: "event",
	},
	gift: {
		person: "person",
		cost: "cost",
		currency: "currency",
		url: "url",
		status: "Idea|Purchased",
	},
	memory: {
		person: "person",
		date: "date",
		photos: "photos",
		event: "event",
	},
} as const;
export type Kind = keyof typeof schema;
export type Life = {
	id: string;
	kind: Kind;
	title: string;
	notes: string;
	created: string;
	updated: string;
	photos: string[];
} & Record<
	| "date"
	| "slot"
	| "flow"
	| "amount"
	| "currency"
	| "category"
	| "method"
	| "merchant"
	| "tags"
	| "reference"
	| "fingerprint"
	| "bill"
	| "due"
	| "status"
	| "saving"
	| "cycle"
	| "destination"
	| "end"
	| "image"
	| "bucket"
	| "trip"
	| "time"
	| "location"
	| "quantity"
	| "birthday"
	| "anniversary"
	| "phone"
	| "email"
	| "address"
	| "preferences"
	| "next"
	| "goal"
	| "person"
	| "channel"
	| "event"
	| "cost"
	| "url",
	string
>;
export const names: Record<Kind, string> = {
	meal: "meal",
	transaction: "transaction",
	payment: "payment",
	budget: "budget",
	saving: "savings goal",
	contribution: "contribution",
	bill: "bill",
	subscription: "subscription",
	trip: "trip",
	activity: "activity",
	pack: "packing item",
	person: "person",
	contact: "interaction",
	meetup: "meetup",
	gift: "gift",
	memory: "memory",
};
export function make(kind: Kind, d: string, p: Partial<Life> = {}): Life {
	const stamp = new Date().toISOString();
	const x = {
		id: `${kind}/${crypto.randomUUID()}`,
		kind,
		title: "",
		notes: "",
		created: stamp,
		updated: stamp,
	} as Life;
	for (const [key, t] of Object.entries(schema[kind]))
		Reflect.set(
			x,
			key,
			t.includes("|")
				? t.split("|")[0]
				: t === "date"
					? d
					: t === "currency"
						? "INR"
						: t === "number"
							? "1"
							: t === "photos"
								? []
								: "",
		);
	return { ...x, ...p };
}
export const currency = (c: Context) => c.values.get("currency") || "INR";
export const create = (c: Context, k: Kind, p: Partial<Life> = {}) =>
	c.lifeEdit(
		make(k, c.today, {
			...("currency" in schema[k] ? { currency: currency(c) } : {}),
			...p,
		}),
	);
export function records(v: Map<string, string>) {
	const list: Life[] = [];
	for (const [id, s] of v)
		if (Object.hasOwn(schema, id.split("/")[0]))
			list.push({ ...JSON.parse(s), id });
	return list;
}
export const rows = (c: Context, k: Kind) => c.life.filter((t) => t.kind === k);
export async function save(c: Context, x: Life, remove = false) {
	const { db, values } = c;
	const value = remove
		? null
		: JSON.stringify({ ...x, updated: new Date().toISOString() });
	if (new Blob([JSON.stringify(value)]).size > 245000)
		throw Error("Shorten this record.");
	await db.transaction("rw", db.rows, db.queue, async () => {
		const existing = await db.rows.get(x.id);
		if (existing?.value !== values.get(x.id))
			throw Error("Record changed. Reopen and try again.");
		await db.save(x.id, value);
	});
}
export async function batch(c: Context, list: Life[]) {
	await c.db.transaction("rw", c.db.rows, c.db.queue, async () => {
		for (const t of list) await save(c, t);
	});
}
export function copyMeals(
	list: Life[],
	from: string,
	to: string,
	length: number,
) {
	return list
		.filter(
			(x) => x.kind === "meal" && x.date >= from && x.date < add(from, length),
		)
		.flatMap((x) => {
			const date = add(to, diff(x.date, from));
			if (
				list.some(
					(y) =>
						y.kind === "meal" &&
						y.date === date &&
						y.slot === x.slot &&
						y.title === x.title,
				)
			)
				return [];
			return [
				make("meal", date, { title: x.title, slot: x.slot, notes: x.notes }),
			];
		});
}
export function dailyMeals(c: Context, d: string) {
	const slots = schema.meal.slot.split("|");
	return rows(c, "meal")
		.filter((x) => x.date === d)
		.sort((a, b) => slots.indexOf(a.slot) - slots.indexOf(b.slot));
}
