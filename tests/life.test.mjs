import "tsx/esm";
import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
const { make, copyMeals } = await import("../src/life/model.ts");
const d = "2026-01-01";
const { calendar } = await import("../src/life/calendar.ts");
test("reviews snapshot net cash, trips and household completions without counting a void", async () => {
	const { summary } = await import("../src/vision/summary.ts");
	const { fresh } = await import("../src/product.ts");
	const task = {
		...fresh("task", d),
		title: "Sweep",
		house: "Chore",
		start: d,
		completedOn: d,
		status: "Completed",
	};
	const bill = make("bill", d, { title: "Rent", amount: "4" });
	const paid = payment(bill, d, d);
	const c = {
		values: new Map(),
		items: [task],
		tasks: [task],
		today: d,
		start: 1,
		projects: [],
		habits: [],
		docs: [],
		life: [
			bill,
			paid,
			make("transaction", d, { amount: "6", flow: "Income" }),
			make("trip", d, { title: "Tour" }),
		],
	};
	const saved = summary(c, d, d).lines;
	paid.status = "Voided";
	assert(saved.includes("Trip · Tour"));
	assert(saved.includes("Household · 1 completed"));
	assert(saved.some((x) => x.includes("net INR 2.00")));
	assert(summary(c, d, d).lines.some((x) => x.includes("net INR 6.00")));
});
test("calendar spans year boundaries and skips cancelled trips and non-leap birthdays", () => {
	const trip = make("trip", d, {
		title: "Journey",
		date: "2025-12-29",
		end: "2026-01-02",
	});
	const p = make("person", d, {
		title: "Alex",
		birthday: "2000-02-29",
		anniversary: "2010-01-01",
		next: d,
	});
	const c = {
		life: [trip, p, make("activity", d, { trip: trip.id, title: "Walk" })],
	};
	assert.deepEqual(
		calendar(c, "2025-12-31", "2026-03-01").map((x) => x.label),
		[
			"Trip · Journey",
			"Trip · Journey",
			"Anniversary · Alex",
			"Contact · Alex",
			"Activity · Walk",
			"Trip · Journey",
		],
	);
	trip.status = "Cancelled";
	assert.equal(calendar(c, d, d).length, 2);
	assert.equal(
		calendar(c, "2028-02-29", "2028-02-29")[0].label,
		"Birthday · Alex",
	);
});
test("copy a day and duplicate a week without overwriting existing meals", () => {
	const a = make("meal", d, { title: "Toast" }),
		b = make("meal", "2026-01-07", { title: "Rice", slot: "Dinner" });
	const copies = copyMeals([a, b], d, "2026-01-08", 7);
	assert.deepEqual(
		copies.map((t) => t.date),
		["2026-01-08", "2026-01-14"],
	);
	assert.notEqual(copies[0].id, a.id);
	assert.equal(copyMeals([a, b, ...copies], d, "2026-01-08", 7).length, 0);
	assert.equal(copyMeals([a, b], d, "2026-02-01", 1).length, 1);
});
const { units, fmt, monthly, payment, occurrences, equivalents } = await import(
	"../src/life/money.ts"
);
test("exact budgets, income, savings and currency isolation", () => {
	const entry = (amount) =>
		make("transaction", d, { amount, category: "Food" });
	const data = monthly(
		[
			entry("0.10"),
			entry("0.20"),
			make("transaction", d, { amount: "1", flow: "Income" }),
			make("transaction", d, { currency: "USD", amount: "999" }),
			make("budget", d, { amount: "0.25" }),
			make("contribution", d, { amount: "0.60" }),
		],
		"INR",
		d,
	);
	assert.equal(data.net, 70n);
	assert.equal(data.categories.get("Food"), 30n);
	assert.equal(fmt(data.remaining, "INR"), "INR -0.05");
	assert.equal(data.saved, 60n);
	assert.equal(units("123.456", "KWD"), 123456n);
	assert.throws(() => units("1.2", "JPY"));
});
test("month end recurrence, deterministic payment identity and subscription rounding", () => {
	const bill = make("bill", "2024-01-31", {
		amount: "10.25",
		cycle: "Monthly",
	});
	assert.deepEqual(occurrences(bill, "2024-02-01", "2024-03-31"), [
		"2024-02-29",
		"2024-03-31",
	]);
	assert.equal(payment(bill, d, d).id, payment(bill, d, "2026-01-02").id);
	assert.deepEqual(equivalents({ ...bill, cycle: "Yearly" }), {
		monthly: 85n,
		annual: 1025n,
	});
});
test("two offline payments converge to one expense; invalid amounts and foreign identities denied", async () => {
	const { fixture } = await import("./fixture.mjs");
	const { Local } = await import("../src/local.ts");
	const { sql, transfer, uid } = await fixture();
	const a = new Local("bill-a"),
		b = new Local("bill-b");
	try {
		const bill = make("bill", d, { title: "Rent", amount: "321.10" });
		await a.save(bill.id, JSON.stringify(bill));
		await assert.rejects(a.sync(transfer));
		await sql.exec(`set test.uid='${uid}'`);
		await a.sync(transfer);
		await b.sync(transfer);
		for (const db of [a, b]) {
			const x = payment(bill, d, d);
			await db.save(x.id, JSON.stringify(x));
		}
		await a.sync(transfer);
		await b.sync(transfer);
		await a.sync(transfer);
		for (const db of [a, b]) {
			const data = (await db.rows.toArray()).map((r) => JSON.parse(r.value));
			assert.equal(monthly(data, "INR", d).expense, 32110n);
			assert.equal(data.filter((x) => x.kind === "payment").length, 1);
		}
		const trip = make("trip", d, { title: "Tour", destination: "Tokyo" }),
			person = make("person", d, { title: "Alex", birthday: "2000-01-01" }),
			saving = make("saving", d, { title: "Trip", amount: "90" });
		const samples = [
			trip,
			person,
			saving,
			...[
				"meal",
				"transaction",
				"budget",
				"contribution",
				"subscription",
				"activity",
				"pack",
				"contact",
				"meetup",
				"gift",
				"memory",
			].map((k) => {
				const sample = make(k, d, { title: k });
				if ("amount" in sample) sample.amount = "10";
				if ("person" in sample) sample.person = person.id;
				if ("trip" in sample) sample.trip = trip.id;
				if ("saving" in sample) sample.saving = saving.id;
				if ("channel" in sample) sample.channel = "Visit";
				return sample;
			}),
		];
		for (const x of samples) await a.save(x.id, JSON.stringify(x));
		await a.sync(transfer);
		await b.sync(transfer);
		for (const x of samples)
			assert.deepEqual(JSON.parse((await b.rows.get(x.id)).value), x);
		for (const bad of [
			{ ...bill, amount: "0.111" },
			{ ...payment(bill, d, d), due: "2026-02-02" },
		])
			await assert.rejects(
				transfer(0, {
					id: bad.id,
					value: JSON.stringify(bad),
					version: 0,
					key: crypto.randomUUID(),
				}),
			);
	} finally {
		a.close();
		b.close();
		await sql.close();
	}
});
const { parseCSV, preview, defaults } = await import("../src/life/csv.ts");
test("CSV mapping, quoted fields, dates, localized amounts, duplicate references and edited imports", () => {
	const data = parseCSV(
		'Type,Amount,Date,Description,Reference\r\nCR,"1.234,50",29/02/2024,"Paid, ""once""",A\nDR,10,01/03/2024,Taxi,B\nCR,99,01/04/2024,C,A\nDR,12,31/02/2024,Food,D',
	);
	const opt = {
		...defaults(data[0]),
		separator: ",",
		income: "CR",
		expense: "DR",
		format: "DD/MM/YYYY",
	};
	const [x, y, z, t] = preview(data, opt, [], "INR");
	assert.equal(x.x.title, 'Paid, "once"');
	assert.equal(x.x.amount, "1234.50");
	assert.equal(y.x.flow, "Expense");
	assert.equal(z.error, "Duplicate");
	assert.equal(t.error, "Invalid date");
	assert.equal(
		preview(data, opt, [{ ...x.x, title: "Changed", reference: "" }], "INR")[0]
			.error,
		"Duplicate",
	);
	assert.throws(() => parseCSV('a,b\n"missing'));
});
