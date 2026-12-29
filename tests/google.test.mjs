import "tsx/esm";
import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { readCalendar, between } = await import("../src/ics.ts");
const { Shelf, store, lookup, feedName } = await import("../src/google.ts");
const { handle, trim } = await import(
	"../supabase/functions/google-calendar/index.ts"
);
const source = await readFile("tests/google.ics", "utf8");
const zone = "Asia/Kolkata";
const show = (list) =>
	list.map((x) => [x.title, x.start, x.time || x.end, x.minutes].join(" "));
test("times, zones, all-day spans, moved and skipped repeats", () => {
	const list = readCalendar(source.replaceAll("\n", "\r\n"), "UTC");
	assert.deepEqual(show(between(list, "2026-03-11", "2026-03-11", zone)), [
		"Goa 2026-03-10 2026-03-12 60",
		"Dentist, check up 2026-03-11 10:00 60",
		"Late show 2026-03-11 23:30 90",
	]);
	assert.deepEqual(show(between(list, "2026-03-13", "2026-03-13", zone)), [
		// New York moved its clocks on 8 March, so this is an hour earlier.
		"US call 2026-03-13 05:30 60",
	]);
	assert.deepEqual(
		show(between(list, "2026-03-14", "2026-04-03", zone)),
		["US call moved 2026-03-27 18:30 30", "US call 2026-04-03 05:30 60"],
	);
	assert.deepEqual(show(between(list, "2026-03-05", "2026-03-06", "UTC")), [
		"US call 2026-03-06 01:00 60",
	]);
	const visit = between(list, "2026-03-11", "2026-03-11", zone)[1];
	assert.equal(visit.location, "Main St; 4");
	assert.equal(visit.notes, "Bring <b>card</b>\nSecond line");
});
test("repeat rules", () => {
	const dates = (start, rule, a, b, extra = "") =>
		between(
			readCalendar(
				`BEGIN:VEVENT\nUID:1\nDTSTART;VALUE=DATE:${start}\nRRULE:${rule}\n${extra}END:VEVENT`,
				"UTC",
			),
			a,
			b,
			"UTC",
		).map((x) => x.start);
	assert.deepEqual(dates("20260131", "FREQ=MONTHLY;COUNT=3", "2026-01-01", "2026-12-31"), ["2026-01-31", "2026-03-31", "2026-05-31"]);
	assert.deepEqual(dates("20260130", "FREQ=MONTHLY;BYDAY=-1FR", "2026-02-01", "2026-03-31"), ["2026-02-27", "2026-03-27"]);
	assert.deepEqual(dates("20240229", "FREQ=YEARLY", "2025-01-01", "2028-12-31"), ["2028-02-29"]);
	assert.deepEqual(dates("20260105", "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20260121", "2026-01-01", "2026-12-31", "EXDATE;VALUE=DATE:20260107\n"), ["2026-01-05", "2026-01-19", "2026-01-21"]);
	assert.deepEqual(dates("20000101", "FREQ=DAILY;INTERVAL=3", "2026-03-01", "2026-03-06").length, 2);
	assert.deepEqual(dates("20260101", "FREQ=SECONDLY;INTERVAL=0", "2026-01-01", "2026-01-02"), ["2026-01-01"]);
});
const url = "https://calendar.google.com/calendar/ical/me%40example.org/private-abc/basic.ics";
const env = (links) => (n) =>
	({ SUPABASE_URL: "https://db.example", GOOGLE_CALENDAR_LINKS: links })[n];
const request = (body = {}, method = "POST") =>
	new Request("https://f.example/google-calendar", {
		method,
		headers: { authorization: "Bearer me", apikey: "key" },
		...(method === "POST" ? { body: JSON.stringify(body) } : {}),
	});
test("only the owner gets events, and guests and links stay private", async () => {
	const asked = [];
	let owner = true;
	const get = async (to, init) => {
		asked.push(String(to));
		if (String(to).startsWith("https://db.example")) {
			assert.equal(init.headers.authorization, "Bearer me");
			return Response.json(owner);
		}
		return new Response(source);
	};
	const good = await handle(request(), env(`mine: ${url}\nhttps://evil.example/x.ics ${url}`), get);
	const text = await good.clone().text();
	assert(!/private-abc|guest@|VALARM|Long ago/.test(text));
	const { calendars } = await good.json();
	assert.equal(calendars.length, 1);
	assert.deepEqual(asked, ["https://db.example/rest/v1/rpc/play_owner", url]);
	const same = await (await handle(request({ known: { [calendars[0].id]: calendars[0].version } }), env(url), get)).json();
	assert.equal(same.calendars[0].text, undefined);
	owner = false;
	asked.length = 0;
	assert.equal((await handle(request(), env(url), get)).status, 403);
	assert.equal(asked.length, 1);
	const broken = await (await handle(request(), env(url), async (to) =>
		String(to).startsWith("https://db.example") ? Response.json(true) : new Response("nope", { status: 404 }))).text();
	assert(/"error":true/.test(broken) && !broken.includes("private"));
	const options = await handle(request({}, "OPTIONS"), env(url), get);
	assert.equal(options.headers.get("access-control-allow-origin"), "https://play-personal.pages.dev");
	// Trimming must not change what is shown.
	const at = (s) => between(readCalendar(s, zone), "2026-03-01", "2026-05-01", zone);
	assert.deepEqual(at(trim(source, "20250101")), at(source));
});
test("saved events survive a broken link and leave with the calendar", async () => {
	const shelf = new Shelf("google:test");
	const text = trim(source, "20250101");
	await store(shelf, { calendars: [{ id: "a", version: "1", text }] }, 1);
	await store(shelf, { calendars: [{ id: "a", error: true }] }, 2);
	const [feed] = await shelf.feeds.toArray();
	assert.equal(feed.broken, true);
	assert.equal(feedName(feed), "Sam, personal");
	const items = lookup([feed], zone)("2026-03-11", "2026-03-11");
	assert.equal(items.length, 3);
	assert(items.every((x) => x.kind === "event" && x.google === "Sam, personal"));
	assert.equal(new Set(items.map((x) => x.id)).size, 3);
	await store(shelf, { calendars: [{ id: "a", version: "1" }] }, 3);
	assert.equal((await shelf.feeds.get("a")).broken, false);
	await assert.rejects(store(shelf, {}, 4));
	await store(shelf, { calendars: [] }, 5);
	assert.equal(await shelf.feeds.count(), 0);
	assert.equal((await shelf.state.get("state")).problem, "links");
	await shelf.delete();
});
