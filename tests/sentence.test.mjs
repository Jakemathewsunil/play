import "fake-indexeddb/auto";
import "tsx/esm";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";
const { understand, record, sorts } = await import("../src/sentence.ts");
const { Local } = await import("../src/local.ts");
const now = "2026-12-29T15:00"; // A Tuesday.
// Each row: what is typed, the type, the title, and the fields that must match.
const cases = [
	["design for create on 29 December at 6 pm", "task", "Design for create", { start: "2026-12-29", time: "18:00" }],
	["I have to do design for create on 29 December at 6 p.m.", "task", "Do design for create", { start: "2026-12-29", time: "18:00" }],
	["meeting with Rahul tomorrow 4 to 5 pm", "event", "Meeting with Rahul", { start: "2026-12-30", time: "16:00", minutes: 60 }],
	["pay rent every month on the 1st, high priority", "task", "Pay rent", { start: "2027-01-01", repeat: "Monthly", priority: "High" }],
	["make a goal of going to Alaska by June 2027", "goal", "Going to Alaska", { end: "2027-06-30" }],
	["goal: save money", "goal", "Save money", { end: "" }],
	["new project website redesign", "project", "Website redesign", { end: "" }],
	["create a project called Portfolio from 5 Jan to 20 Feb", "project", "Portfolio", { start: "2027-01-05", end: "2027-02-20" }],
	["submit report by 5pm friday", "task", "Submit report", { start: "", due: "2027-01-01", remind: "2027-01-01T17:00" }],
	["remind me to call mum at 5pm", "task", "Call mum", { time: "17:00", remind: "2026-12-29T17:00" }],
	["prepare for meeting on friday", "task", "Prepare for meeting", { start: "2027-01-01" }],
	["dinner with Sam at 8 tomorrow", "event", "Dinner with Sam", { time: "20:00" }],
	["gym every monday and thursday at 7am until 30 June", "task", "Gym", { start: "2026-12-31", repeat: "Weekdays", days: [1, 4], until: "2027-06-30" }],
	["water plants every 3 days", "task", "Water plants", { repeat: "Custom", interval: 3, unit: "Daily" }],
	["exercise daily at 6 am", "task", "Exercise", { start: "2026-12-30", repeat: "Daily" }],
	["trip party 29-31 December", "event", "Trip party", { start: "2026-12-29", end: "2026-12-31", time: "" }],
	["lunch 11 to 1 pm on 3/1/2027", "event", "Lunch", { start: "2027-01-03", time: "11:00", minutes: 120 }],
	["party 10 pm to 2 am today", "event", "Party", { time: "22:00", minutes: 240 }],
	["finish slides next friday", "task", "Finish slides", { start: "2027-01-08" }],
	["call the bank in 2 hours", "task", "Call the bank", { start: "2026-12-29", time: "17:00" }],
	["tonight watch movie", "task", "Watch movie", { start: "2026-12-29", time: "20:00" }],
	['read "9 to 5" tomorrow at 8', "task", "9 to 5", { start: "2026-12-30", time: "08:00" }],
	["urgent: reply to Asha", "task", "Reply to Asha", { priority: "Urgent" }],
	["I have to design a poster on the 29th of December at 6", "task", "Design a poster", { start: "2026-12-29", time: "18:00" }],
	["remind me tomorrow at 9 am to pay the bill", "task", "Pay the bill", { remind: "2026-12-30T09:00" }],
	["schedule meeting with Tom next week", "event", "Meeting with Tom", { start: "2027-01-04" }],
	["create event poster tomorrow", "task", "Create event poster", { start: "2026-12-30" }],
	["workout at 6 every morning", "task", "Workout", { start: "2026-12-30", time: "06:00", repeat: "Daily" }],
	// Words that only look like dates or commands stay in the title.
	["buy sun cream", "task", "Buy sun cream", { start: "" }],
	["fix the 1st draft", "task", "Fix the 1st draft", { start: "" }],
	["look at 6 houses", "task", "Look at 6 houses", { time: "" }],
	["may the force be with you", "task", "May the force be with you", { start: "" }],
	["review 31 June plans", "task", "Review 31 June plans", { start: "" }],
	["create project report tomorrow", "task", "Create project report", { start: "2026-12-30" }],
	["read chapter 4-5 tomorrow", "task", "Read chapter 4-5", { time: "" }],
	["meeting with bank", "task", "Meeting with bank", { start: "" }],
];
for (const [text, sort, title, fields] of cases)
	test(text, () => {
		const p = understand(text, now);
		assert.equal(p.sort, sort);
		assert.equal(p.title, title);
		for (const [k, v] of Object.entries(fields)) assert.deepEqual(p[k], v, k);
	});
// Natural ways to say a day. Each row: the phrase, the field it fills, the date.
const phrases = [
	["2nd week of January", "start", "2027-01-11"],
	["january 2nd week", "start", "2027-01-11"],
	["by the 2nd week of January", "due", "2027-01-14"],
	["last week of January", "start", "2027-01-25"],
	["next month 3rd week", "start", "2027-01-18"],
	["14 days later", "start", "2027-01-12"],
	["2 weeks from now", "start", "2027-01-12"],
	["a month later", "start", "2027-01-29"],
	["after a couple of weeks", "start", "2027-01-12"],
	["in 2-3 weeks", "start", "2027-01-19"],
	["in two weeks' time", "start", "2027-01-12"],
	["in a fortnight", "start", "2027-01-12"],
	["in 3 working days", "start", "2027-01-01"],
	["within 2 weeks", "due", "2027-01-12"],
	["in the next 10 days", "due", "2027-01-08"],
	["due in 2 weeks", "due", "2027-01-12"],
	["2 weeks from tomorrow", "start", "2027-01-13"],
	["a week from friday", "start", "2027-01-08"],
	["3 days before 20 January", "start", "2027-01-17"],
	["the day after 5 January", "start", "2027-01-06"],
	["the day after tomorrow", "start", "2026-12-31"],
	["first monday of january", "start", "2027-01-04"],
	["last friday of the month", "start", "2027-01-29"],
	["15th of next month", "start", "2027-01-15"],
	["next month on the 15th", "start", "2027-01-15"],
	["week after next", "start", "2027-01-11"],
	["next to next week", "start", "2027-01-11"],
	["friday next week", "start", "2027-01-08"],
	["next week on friday", "start", "2027-01-08"],
	["friday 8 january", "start", "2027-01-08"],
	["monday the 11th", "start", "2027-01-11"],
	["week of 13 January", "start", "2027-01-11"],
	["beginning of february", "start", "2027-02-01"],
	["mid january", "start", "2027-01-15"],
	["late february", "start", "2027-02-21"],
	["next january", "due", "2027-01-31"],
	["5 march next year", "start", "2027-03-05"],
	["by eod friday", "due", "2027-01-01"],
	["by month end", "due", "2026-12-31"],
	["sometime next week", "start", "2027-01-04"],
	["after friday", "start", "2027-01-02"],
];
for (const [phrase, field, date] of phrases)
	test(`phrase: ${phrase}`, () => {
		const p = understand(`message the company ${phrase}`, now);
		assert.equal(p[field], date);
		assert.equal(p[field === "due" ? "start" : "due"], "");
		assert.equal(p.title, "Message the company");
	});
test("phrases for hours, repeats, goals and events", () => {
	const later = understand("call mum 2 hours later", now);
	assert.deepEqual([later.title, later.start, later.time], ["Call mum", "2026-12-29", "17:00"]);
	const other = understand("water plants on alternate days", now);
	assert.deepEqual([other.title, other.interval, other.unit], ["Water plants", 2, "Daily"]);
	assert.equal(understand("clean fridge every fortnight", now).unit, "Weekly");
	assert.equal(understand("goal: run a marathon 6 months from now", now).end, "2027-06-29");
	const met = understand("meeting with Asha 2 weeks from now at 4 pm", now);
	assert.deepEqual([met.sort, met.start, met.time], ["event", "2027-01-12", "16:00"]);
});
test("a week already begun starts today, and a finished one is next year's", () => {
	const at = (day) => understand("pay 2nd week of January", `${day}T10:00`).start;
	assert.equal(at("2027-01-13"), "2027-01-13");
	assert.equal(at("2027-01-15"), "2028-01-10");
});
test("words that only look like the new phrases stay", () => {
	for (const text of ["First week may be hard", "This may be wrong", "Read 2 weeks notice", "Mid year review"]) {
		const p = understand(text, now);
		assert.deepEqual([p.title, p.start, p.due], [text, "", ""]);
	}
	assert.equal(understand("rest for 2 weeks from 5 January", now).start, "2027-01-05");
});
test("a chosen type wins, and only a type gives no title", () => {
	const p = understand("meeting with bank", now, "event");
	assert.equal(p.sort, "event");
	assert.equal(p.start, "2026-12-29");
	assert.equal(understand("buy milk tomorrow", now, "goal").end, "2026-12-30");
	assert.equal(understand("new event", now).title, "");
	assert.equal(understand("tomorrow at 5", now).title, "");
});
test("the cloud accepts every record, whichever type is chosen", async () => {
	const { uid, sql, transfer } = await fixture();
	await sql.exec(`set test.uid='${uid}'`);
	const db = new Local("sentences");
	for (const text of [...cases.map((c) => c[0]), ...phrases.map((p) => `message ${p[0]}`)])
		for (const sort of sorts) {
			const x = record(understand(text, now, sort), now.slice(0, 10));
			assert.equal(x.kind, sort);
			assert(!x.end || !x.start || x.end >= x.start, `${sort}: ${text}`);
			await db.save(x.id, JSON.stringify(x));
			await assert.doesNotReject(db.sync(transfer), `${sort}: ${text}`);
		}
	assert.equal(await db.pending(), 0);
	await sql.close();
});
