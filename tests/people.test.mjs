import "tsx/esm";
import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
const { make } = await import("../src/life/model.ts");
const { findPeople, peopleCSV, peopleColumns, peoplePrompt, readPeople } = await import(
	"../src/life/people-data.ts"
);
const d = "2026-01-01";
const header = peopleColumns.join(",");
test("an export imports back with every detail", () => {
	const p = make("person", d, {
		title: 'Zoë "Zed" Ng',
		category: "Friend",
		birthday: "2000-02-29",
		anniversary: "2020-05-06",
		phone: "+91 98765 43210",
		email: "z@example.com",
		address: "1 High St, Leeds",
		preferences: "Tea",
		next: "2026-02-03",
		notes: "Line one\nLine, two",
	});
	const { entries, ignored } = readPeople(peopleCSV([p, make("trip", d)]), [], d);
	assert.equal(entries.length, 1);
	assert.deepEqual(ignored, []);
	const { id, created, updated, ...rest } = entries[0].x;
	const { id: _, created: __, updated: ___, ...want } = p;
	assert.deepEqual(rest, want);
	assert.equal(rest.goal, "");
});
test("problem rows are skipped with a reason and good rows are kept", () => {
	const people = [make("person", d, { title: "Alex" })];
	const { entries, ignored } = readPeople(
		"name,Birthday,Email,Shoe size\nALEX,,,\nBea,1990-05-06,,9\nbea,,,\nCy,06/05/1990,,\nDee,2001-02-29,,\nEd,,nope,\n,,x@example.com,\nFay,\n",
		people,
		d,
	);
	assert.deepEqual(ignored, ["Shoe size"]);
	assert.deepEqual(
		entries.map((x) => !!x.x),
		[false, true, false, false, false, false, false, false],
	);
	assert(entries.every((x) => x.x || x.error));
	assert.throws(() => readPeople("Who\nAlex\n", [], d), /no Name column/);
});
test("the example in the prompt can be imported", () => {
	const line = peoplePrompt.split("\n").find((x) => x.startsWith("Sam Lee,"));
	const [entry] = readPeople(`${header}\n${line}\n`, [], d).entries;
	assert.equal(entry.error, "");
	assert.equal(entry.x.address, "12 Park Road, Springfield");
});
test("search finds people by any detail, in any word order", () => {
	const zoe = make("person", d, { title: "Zoë Ng", category: "Friend", birthday: "2000-02-29", phone: "+91 98765 43210" });
	const sam = make("person", d, { title: "Sam", address: "1 High St, Leeds" });
	const gift = make("gift", d, { title: "Red scarf", person: sam.id });
	const find = (s) => findPeople([zoe, sam], [zoe, sam, gift], s).map((x) => x.title);
	assert.deepEqual(find("  "), ["Zoë Ng", "Sam"]);
	for (const s of ["zoe", "ZOË", "friend zoe", "february", "9876543210", "98765 432"])
		assert.deepEqual(find(s), ["Zoë Ng"], s);
	for (const s of ["leeds", "scarf", "sam high"]) assert.deepEqual(find(s), ["Sam"], s);
	assert.deepEqual(find("zoe leeds"), []);
});
