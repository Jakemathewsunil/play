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
	for (const [text] of cases)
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
