import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4341, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	const btn = (name) => page.getByRole("button", { name, exact: true }),
		note = (name) =>
			page.getByRole("article", { name: `Sticky note: ${name}`, exact: true }),
		text = page.getByLabel("Note text");
	const saved = () => page.waitForTimeout(250);
	const near = (a, b) => assert(Math.abs(a - b) <= 8, `${a} is not near ${b}`);
	const drag = async (from, dx, dy) => {
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
		await page.mouse.up();
		await saved();
	};
	await page.goto("http://127.0.0.1:4341/");
	await btn("Important shit").click();
	await btn("Add sticky note").click();
	await text.fill("# Rent\n**pay** it\n- one\n- [x] two\n[site](https://example.com)");
	await text.press("Escape");
	const rent = note("# Rent");
	await rent.locator(".h1", { hasText: "Rent" }).waitFor();
	assert.equal(await rent.locator("strong").innerText(), "pay");
	assert.equal(await rent.locator("li").count(), 2);
	assert.equal(await rent.locator("a").getAttribute("href"), "https://example.com");
	console.log("Add, write and Markdown passed");

	// Formatting shows while writing, and the text stays exactly as typed.
	await btn("Add sticky note").click();
	await text.waitFor();
	await page.keyboard.type("#List");
	await page.keyboard.press("Enter");
	await page.keyboard.type("- **milk**");
	await page.keyboard.press("Enter");
	await page.keyboard.type("eggs");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await page.keyboard.type("end");
	assert.equal(await text.evaluate((e) => e.textContent), "#List\n- **milk**\n- eggs\nend");
	assert.equal(await text.locator(".bold").innerText(), "milk");
	assert.equal(await text.locator(".h1").innerText(), "#List");
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("End");
	await page.keyboard.type("!");
	assert.equal(await text.evaluate((e) => e.textContent), "#List\n- **milk**\n- eggs!\nend");
	await page.keyboard.press("Control+z");
	assert.equal(await text.evaluate((e) => e.textContent), "#List\n- **milk**\n- eggs\nend");
	await page.keyboard.press("Control+y");
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Backspace");
	assert.equal(await text.evaluate((e) => e.textContent), "");
	await page.keyboard.type("<b>x</b>");
	assert.equal(await text.locator("b").count(), 0);
	await text.press("Escape");
	page.once("dialog", (d) => d.accept());
	await btn("Delete <b>x</b>").click();
	console.log("Writing Markdown live passed");

	// Drag by the text, then by the strip. Neither may open the editor.
	let a = await rent.boundingBox();
	await drag({ x: a.x + 100, y: a.y + 140 }, -200, -60);
	let b = await rent.boundingBox();
	near(b.x, a.x - 200);
	near(b.y, a.y - 60);
	assert.equal(await text.count(), 0);
	await drag({ x: b.x + 15, y: b.y + 14 }, 50, 30);
	a = await rent.boundingBox();
	near(a.x, b.x + 50);
	near(a.y, b.y + 30);
	await drag({ x: a.x + a.width - 6, y: a.y + a.height - 6 }, 90, 60);
	b = await rent.boundingBox();
	near(b.width, a.width + 90);
	near(b.height, a.height + 60);
	await drag({ x: b.x + b.width - 6, y: b.y + b.height - 6 }, -900, -700);
	assert.equal((await rent.boundingBox()).width, 168);
	await drag({ x: b.x + 15, y: b.y + 14 }, -1200, -800);
	const edge = await page.locator(".stickies").boundingBox();
	near((await rent.boundingBox()).x, edge.x);
	await page.reload();
	await rent.waitFor();
	near((await rent.boundingBox()).x, edge.x);
	assert.equal((await rent.boundingBox()).width, 168);
	console.log("Move, resize, limits and reload passed");

	// Stack a second note on top of the first.
	await btn("Add sticky note").click();
	await text.fill("Call mum");
	await text.press("Escape");
	const mum = note("Call mum");
	const from = await mum.boundingBox(),
		to = await rent.boundingBox();
	assert(await btn("Send Call mum backward").isDisabled());
	await drag({ x: from.x + 15, y: from.y + 14 }, to.x + 56 - from.x, to.y + 56 - from.y);
	const top = () =>
		page.evaluate(
			([x, y]) =>
				document.elementFromPoint(x, y).closest("article").getAttribute("aria-label"),
			[to.x + 120, to.y + 100],
		);
	assert.equal(await top(), "Sticky note: Call mum");
	await btn("Send Call mum backward").click();
	await saved();
	assert.equal(await top(), "Sticky note: # Rent");
	// The buttons also work while writing on the covered note.
	await mum.locator(".words").click({ position: { x: 150, y: 140 } });
	await text.press("End");
	await text.pressSequentially(" today");
	await page.getByRole("button", { name: /^Bring Call mum.* forward$/ }).click();
	await saved();
	assert.equal(await text.count(), 0);
	assert.equal(await top(), "Sticky note: Call mum today");
	await page.reload();
	await note("Call mum today").waitFor();
	assert.equal(await top(), "Sticky note: Call mum today");
	console.log("Stacking passed");

	// Leaving the page mid-sentence keeps the text.
	await note("Call mum today").locator(".words").click({ position: { x: 100, y: 100 } });
	await text.pressSequentially("!");
	await btn("Tasks").click();
	await btn("Important shit").click();
	await note("Call mum today!").waitFor();
	const grip = btn("Move Call mum today!");
	const before = await note("Call mum today!").boundingBox();
	await grip.press("ArrowRight");
	await saved();
	near((await note("Call mum today!").boundingBox()).x, before.x + 14);
	page.once("dialog", (d) => d.accept());
	await btn("Delete Call mum today!").click();
	await note("Call mum today!").waitFor({ state: "detached" });
	console.log("Leaving, keyboard and delete passed");

	// Each colour is saved and stays readable, also while writing.
	await page.addScriptTag({ content: axe.source });
	const paper = () => rent.evaluate((e) => getComputedStyle(e).backgroundColor);
	const seen = new Set();
	for (const color of ["Sand", "Pink", "Lilac", "Blue", "Mint", "Green", "Cream", "Yellow", "Blue"]) {
		await btn("Change color of # Rent").click();
		await rent.getByRole("button", { name: color, exact: true }).click();
		await saved();
		seen.add(await paper());
		await btn("Change color of # Rent").click();
		await rent.locator(".words").focus();
		await page.keyboard.press("Enter");
		await text.waitFor();
		assert.deepEqual(await page.evaluate(async () => (await window.axe.run(".sticky")).violations.map((v) => [v.id, v.nodes[0].target])), [], color);
		if (color === "Pink") await page.screenshot({ path: "artifacts/sticky-colors.png" });
		// Picking a colour does not interrupt writing.
		await rent.getByRole("button", { name: color, exact: true }).click();
		assert.equal(await text.count(), 1);
		await text.press("Escape");
	}
	assert.equal(seen.size, 8);
	await page.reload();
	await rent.waitFor();
	assert.equal(await paper(), "rgb(223, 233, 242)");
	console.log("Colours passed");

	// Thoughts are bullets under the board. Dragging one up makes it a note.
	const think = page.locator(".card").getByLabel("Catch a thought");
	for (const s of ["First idea", "Second idea", "Third idea"]) {
		await think.fill(s);
		await think.press("Enter");
		await page.locator(".thoughts li", { hasText: s }).waitFor();
	}
	assert.equal(await page.locator(".thoughts li").count(), 3);
	const canvas = await page.locator(".stickies").boundingBox(),
		cards = await page.locator(".inbox").boundingBox();
	assert(cards.y >= canvas.y + canvas.height);
	await page.locator(".thoughts li", { hasText: "Second idea" }).dragTo(page.locator(".stickies"), { targetPosition: { x: 500, y: 330 } });
	await note("Second idea").waitFor();
	assert.equal(await page.locator(".thoughts li").count(), 2);
	await btn("Make a sticky note from First idea").click();
	await note("First idea").waitFor();
	assert.equal(await page.locator(".thoughts li").count(), 1);
	// The plus opens the task to plan it. The bin deletes it, after asking.
	assert.equal(await page.getByText("Clear your inbox").count(), 0);
	await btn("Make a plan for Third idea").click();
	const plan = page.getByRole("dialog");
	await plan.waitFor();
	assert.equal(await plan.getByLabel("Title", { exact: true }).inputValue(), "Third idea");
	await page.keyboard.press("Escape");
	await plan.waitFor({ state: "detached" });
	await think.fill("Fourth idea");
	await think.press("Enter");
	const fourth = page.locator(".thoughts li", { hasText: "Fourth idea" });
	await fourth.waitFor();
	page.once("dialog", (d) => d.dismiss());
	await btn("Delete Fourth idea").click();
	await saved();
	assert.equal(await fourth.count(), 1);
	page.once("dialog", (d) => d.accept());
	await btn("Delete Fourth idea").click();
	await fourth.waitFor({ state: "detached" });
	assert.equal(await page.locator(".thoughts li").count(), 1);
	await page.reload();
	await note("Second idea").waitFor();
	assert.equal(await page.locator(".thoughts li").count(), 1);
	await btn("Reset").click();
	await page.getByText("Tidy up").waitFor();
	assert.equal(await page.getByText("Empty your head").count(), 0);
	assert.equal(await page.getByText("Clear your inbox").count(), 0);
	await btn("Important shit").click();
	console.log("Thoughts, drag to note and Reset passed");

	// The page is saved under a name the cloud accepts.
	const names = await page.evaluate(
		() =>
			new Promise((done) => {
				const open = indexedDB.open("play-prototype-v2");
				open.onsuccess = () => {
					const get = open.result.transaction("rows").objectStore("rows").getAll();
					get.onsuccess = () => {
						open.result.close();
						done(get.result.map((r) => `${r.id}=${r.value}`));
					};
				};
			}),
	);
	assert(names.some((s) => s.startsWith("recent=Vision Board")));
	assert(!names.some((s) => s.includes("Important Shit")));
	await page.goto("http://127.0.0.1:4341/#Navigation");
	await btn("Move Important shit up").click();
	await btn("Pin Important shit").click();
	await page.locator(".favorites").getByText("Important shit").waitFor();
	const order = await page.evaluate(
		() =>
			new Promise((done) => {
				const open = indexedDB.open("play-prototype-v2");
				open.onsuccess = () => {
					const get = open.result.transaction("rows").objectStore("rows").get("order");
					get.onsuccess = () => {
						open.result.close();
						done(get.result.value.split(","));
					};
				};
			}),
	);
	assert.equal(new Set(order).size, 25);
	assert(order.includes("Vision Board") && !order.includes("Important Shit"));
	console.log("Saved page names passed");

	await page.goto("http://127.0.0.1:4341/#Important%20Shit");
	await rent.waitFor();
	await page.addScriptTag({ content: axe.source });
	for (const width of [1366, 820, 375, 320]) {
		await page.setViewportSize({ width, height: 850 });
		await page.screenshot({ path: `artifacts/sticky${width}.png` });
		assert(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			`width ${width}`,
		);
	}
	const issues = await page.evaluate(async () =>
		(await window.axe.run()).violations.map((v) => [v.id, v.nodes[0].target]),
	);
	assert.deepEqual(issues, []);
	assert.deepEqual(errors, []);
	console.log("Layout and accessibility passed");
} finally {
	await browser.close();
	server.httpServer.close();
}
