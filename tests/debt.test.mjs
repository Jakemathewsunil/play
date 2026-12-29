import "fake-indexeddb/auto";
import "tsx/esm";
import { fixture } from "./fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const { readDebt, effect, balance, book } = await import("../src/life/debt.ts");
const today = "2026-12-29";
const read = (s, name = "Akash") => readDebt(s, name, today, "INR");
const net = (list) =>
	balance(
		list.map((s) => {
			const r = read(s);
			assert(r.amount && r.by, s);
			return { ...r, currency: "INR" };
		}),
	);
test("Who did what, in many wordings", () => {
	const cases = {
		"them owes 500": ["Akash owes me 500", "they owe me 500", "he owed me ₹500", "akash borrowed 500", "Akash took Rs. 500 from me", "owes 500", "owes me 500", "Akash has to pay me 500", "she will give me 500", "Akash still needs to pay me 500 rupees", "500 akash owes me"],
		"them paid 500": ["Akash paid me 500", "they paid me 500 back", "paid me 500", "he returned 500", "Akash gave me 500", "got 500 from Akash", "I received 500 from him", "received 500", "Akash lent me 500", "Akash sent me 500rs", "Akash paid 500 for me"],
		"me owes 500": ["I owe Akash 500", "i owe them 500", "owe 500", "I borrowed 500 from Akash", "borrowed 500", "I have to pay Akash 500", "I need to give him 500"],
		"me paid 500": ["I paid Akash 500", "paid Akash 500", "gave him 500", "I gave 500 to Akash", "lent 500", "I lent Akash 500", "I returned 500 to them", "Akash got 500 from me", "I paid 500 for Akash", "I’ve paid him 500"],
	};
	for (const [want, list] of Object.entries(cases))
		for (const s of list) {
			const r = read(s);
			assert.equal(`${r.by} ${r.move} ${r.amount}`, want, s);
		}
});
test("Unclear sentences are asked about, never guessed", () => {
	for (const s of ["500", "paid 500", "dinner 500", "Akash hasn't paid me 500", "Akash did not pay me 500"])
		assert.equal(read(s).by, undefined, s);
	for (const s of ["Akash owes me", "Akash owes me 500 and paid 300", "owes me 0", "owes me 5.555", "owes me 99999999999999"])
		assert(read(s).problem && !read(s).amount, s);
});
test("Amounts, dates and reasons", () => {
	const amount = (s) => read(`Akash owes me ${s}`).amount;
	assert.deepEqual(["1,50,000", "1.5k", "2 lakh", "99.50", "₹ 1,200.75", "20 thousand", "007"].map(amount), ["150000", "1500", "200000", "99.5", "1200.75", "20000", "7"]);
	assert.equal(read("Akash owes me 500 for dinner").title, "dinner");
	const trip = read("Akash owes me 500 for 2 tickets");
	assert.deepEqual([trip.amount, trip.title], ["500", "2 tickets"]);
	assert.equal(read("Akash owes me 500 for 12 marbles").date, today);
	const date = (s) => read(`Akash paid me 500 ${s}`);
	assert.deepEqual(["", "yesterday", "3 days ago", "on 12 dec", "dec 12", "on 31st December", "31 feb"].map((s) => date(s).date), [today, "2026-12-28", "2026-12-26", "2026-12-12", "2026-12-12", "2025-12-31", today]);
	assert.equal(date("yesterday for rent").title, "rent");
});
test("Names with spaces, capitals and symbols", () => {
	assert.equal(read("priya paid me 20", "Priya Nair").by, "them");
	assert.equal(read("I paid Priya Nair 20", "Priya Nair").by, "me");
	assert.equal(read("José paid me 20", "José").by, "them");
	assert.equal(read("A+ (gym) owes me 20", "A+ (gym)").by, "them");
	assert.equal(read("Will paid me 20", "Will").move, "paid");
});
test("The final amount is netted exactly", () => {
	assert.equal(net(["Akash owes me 500", "Akash paid me 300 back"]), 20000n);
	assert.equal(net(["Akash owes me 500", "Akash paid me 700"]), -20000n);
	assert.equal(net(["I owe Akash 500", "I paid Akash 500"]), 0n);
	assert.equal(net(["Akash owes me 0.1", "Akash owes me 0.2", "Akash paid me 0.3"]), 0n);
	assert.equal(effect({ by: "me", move: "owes", amount: "5", currency: "INR" }), -500n);
	const p = { id: "debtor/1", title: "Akash", created: "" };
	const e = (id, person, currency) => ({ id: `debt/${id}`, person, by: "them", move: "owes", amount: "5", currency, date: today, title: "", text: "", created: id });
	const v = new Map([p, e("a", p.id, "INR"), e("b", p.id, "USD"), e("c", "debtor/2", "INR")].map((x) => [x.id, JSON.stringify(x)]));
	assert.deepEqual(book(v, "INR").map((x) => [x.list.length, x.total]), [[1, 500n]]);
});
test("The cloud accepts debts, syncs them, and refuses anything malformed", async () => {
	const { Local } = await import("../src/local.ts");
	const { createBackup, openBackup } = await import("../src/backup.ts");
	const { uid, sql, transfer } = await fixture();
	await sql.exec(`set test.uid='${uid}'`);
	const a = new Local("debt-a"),
		b = new Local("debt-b");
	const created = new Date().toISOString();
	const p = { id: `debtor/${crypto.randomUUID()}`, title: "José", created };
	const debt = (text, currency = "INR") => {
		const { amount, by, move, date, title } = readDebt(text, p.title, today, currency);
		return { id: `debt/${crypto.randomUUID()}`, person: p.id, by, move, amount, currency, date, title, text, created };
	};
	const list = [debt("José owes me 500.50 for dinner"), debt("José paid me 300"), debt("I owe José 70", "JPY"), debt("I lent 1.234", "KWD"), debt("José owes me 999999999999")];
	for (const x of [p, ...list]) await a.save(x.id, JSON.stringify(x));
	await a.sync(transfer);
	await b.sync(transfer);
	assert.equal(await a.queue.count(), 0);
	const values = new Map((await b.rows.toArray()).map((r) => [r.id, r.value]));
	assert.equal(book(values, "INR")[0].list.length, 3);
	const kept = await openBackup((await createBackup(b)).blob);
	assert.equal(kept.rows.size, 6);
	for (const x of [...list, p]) await b.save(x.id, null);
	await b.sync(transfer);
	await a.sync(transfer);
	assert((await a.rows.toArray()).every((r) => r.value === null));
	const ok = list[0];
	const send = (x, id = x.id) => transfer(0, { id, value: JSON.stringify(x), version: 0, key: crypto.randomUUID() });
	const id = () => `debt/${crypto.randomUUID()}`;
	const { text, ...short } = ok;
	for (const bad of [{ amount: "0" }, { amount: "-5" }, { amount: "1.234" }, { amount: 5 }, { by: "you" }, { move: "x" }, { person: "person/1" }, { date: "2026-02-30" }, { currency: "inr" }, { extra: "1" }, { created: "x" }])
		await assert.rejects(send({ ...ok, id: id(), ...bad }), /Invalid preference/, JSON.stringify(bad));
	await assert.rejects(send({ ...short, id: id() }), /Invalid preference/);
	await assert.rejects(send(ok, id()), /Invalid preference/);
	await assert.rejects(send({ id: `debtor/${crypto.randomUUID()}`, title: " ", created }), /Invalid preference/);
	// Running the update twice changes nothing.
	const { readFile } = await import("node:fs/promises");
	await sql.exec("reset role");
	await sql.exec(await readFile("supabase/migrations/0007_debts.sql", "utf8"));
	await sql.exec("set role authenticated");
	assert((await transfer(0, null)).changes.length > 0);
	await assert.rejects(sql.query("select play_private.debts('a','b')"));
});
