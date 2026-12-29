import "fake-indexeddb/auto";
import "tsx/esm";
import { fixture } from "./fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const { Local } = await import("../src/local.ts");
const { make } = await import("../src/vision/model.ts");
const { Markdown } = await import("../src/life/markdown.tsx");
const { restack } = await import("../src/life/sticky.tsx");
const { enter } = await import("../src/life/write.tsx");
const { plain } = await import("../src/inbox.tsx");
const { fresh } = await import("../src/product.ts");
const html = (s) =>
	renderToStaticMarkup(createElement(Markdown, null, s));
test("The cloud accepts sticky notes at every limit, edits and deletes", async () => {
	const { uid, sql, transfer } = await fixture();
	await sql.exec(`set test.uid='${uid}'`);
	const a = new Local("sticky-a"),
		b = new Local("sticky-b");
	const note = (p) =>
		make("tile", "2026-12-29", {
			board: "board/00000000-0000-4000-8000-000000000002",
			title: "Sticky note",
			color: "#f1efcd",
			...p,
		});
	const list = [
		note({ x: 0, y: 0, w: 12, h: 10, notes: "" }),
		note({ x: 100, y: 100, w: 100, h: 100, layer: 900, notes: "**hi**\n- x" }),
	];
	for (const x of list) await a.save(x.id, JSON.stringify(x));
	await a.save("nav/Vision Board", "pinned");
	await a.sync(transfer);
	await b.sync(transfer);
	assert.deepEqual(JSON.parse((await b.rows.get(list[1].id)).value), list[1]);
	// Moving on one device while writing on the other keeps both changes.
	await a.save(list[0].id, JSON.stringify({ ...list[0], x: 40 }));
	await b.save(list[0].id, JSON.stringify({ ...list[0], notes: "Pay rent" }));
	await a.sync(transfer);
	await b.sync(transfer);
	const both = JSON.parse((await b.rows.get(list[0].id)).value);
	assert.deepEqual([both.x, both.notes], [40, "Pay rent"]);
	await b.save(list[1].id, null);
	await b.sync(transfer);
	await a.sync(transfer);
	assert.equal((await a.rows.get(list[1].id)).value, null);
});
test("Forward and backward skip notes that do not touch", () => {
	const at = (id, x) => ({ id, x, y: 0, w: 12, h: 10 });
	const pile = [at("a", 0), at("far", 80), at("b", 5)];
	const ids = (l) => l?.map((n) => n.id).join();
	assert.equal(ids(restack(pile, "a", 1)), "far,b,a");
	assert.equal(ids(restack(pile, "b", -1)), "b,a,far");
	assert.equal(restack(pile, "far", 1), undefined);
	assert.equal(restack(pile, "b", 1), undefined);
});
test("Markdown", () => {
	assert.equal(html("**a** and *b* ~~c~~ `d`"), "<p><strong>a</strong> and <em>b</em> <del>c</del> <code>d</code></p>");
	assert.equal(html("# Big\ntext\nmore"), '<p class="h1">Big</p><p>text\nmore</p>');
	assert.equal(html("- a\n  - b\n- c"), "<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
	assert.equal(html("3. a\n4. b"), '<ol start="3"><li>a</li><li>b</li></ol>');
	assert.equal(html("- [x] done"), '<ul><li class="todo">☑ done</li></ul>');
	assert.equal(html("> q\n\n---"), "<blockquote><p>q</p></blockquote><hr/>");
	assert.equal(html("```\n**x**\n```"), "<pre><code>**x**</code></pre>");
	assert.equal(html("snake_case_name 2 * 3 * 4"), "<p>snake_case_name 2 * 3 * 4</p>");
	assert.match(html("[x](https://a.co) https://b.co."), /href="https:\/\/a.co".*href="https:\/\/b.co".*<\/a>\./);
	assert.doesNotMatch(html("[x](javascript:alert(1)) <img src=x onerror=1>"), /<a|<img/);
});
test("Markdown without the space after the mark", () => {
	assert.equal(html("#Rent"), '<p class="h1">Rent</p>');
	assert.equal(html("-milk\n•eggs\n*bread"), "<ul><li>milk</li><li>eggs</li><li>bread</li></ul>");
	assert.equal(html("1.one\n2.two"), '<ol start="1"><li>one</li><li>two</li></ol>');
	assert.equal(html("[] a\n[x] b"), '<ul><li class="todo">☐ a</li><li class="todo">☑ b</li></ul>');
	assert.equal(html("- a\n1. b"), '<ul><li>a</li></ul><ol start="1"><li>b</li></ol>');
	for (const s of ["-5 degrees", "#1 thing", "1.5 kg", "*soon* maybe", "--", "3.", "+91 98"])
		assert.doesNotMatch(html(s), /<li|class="h/, s);
	assert.match(html("[x](https://a.co)"), /<a /);
});
test("Enter continues a list and ends it on an empty point", () => {
	const at = (s) => enter(s, s.length, s.length)[0];
	assert.equal(at("- milk"), "- milk\n- ");
	assert.equal(at("- milk\n- "), "- milk\n");
	assert.equal(at("9. a"), "9. a\n10. ");
	assert.equal(at("- [x] a"), "- [x] a\n- [ ] ");
	assert.equal(at("- [ ] "), "");
	assert.equal(at("[] a"), "[] a\n[ ] ");
	assert.equal(at("hello"), "hello\n");
	assert.deepEqual(enter("- ab", 3, 3), ["- a\n- b", 6]);
	assert.deepEqual(enter("", 0, 0), ["\n", 1]);
});
test("Only a thought that is just words is replaced by its note", () => {
	const t = { ...fresh("task", "2026-12-29"), title: "a", notes: "b" };
	assert.equal(plain(t), true);
	assert.equal(plain({ ...t, house: "", goal: "", completedOn: "" }), true);
	assert.equal(plain({ ...t, priority: "High" }), false);
	assert.equal(plain({ ...t, steps: [{ id: "1", title: "x", done: false, date: "" }] }), false);
});
