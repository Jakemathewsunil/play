// node tests/shots.mjs <outDir> [widths] [pages]   (needs "npm run preview" running)
import { chromium } from "playwright";
import axe from "axe-core";
import { mkdirSync } from "node:fs";
import { seed } from "./demo.mjs";
const [out, widths = "1440", only = ""] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const all = ["Home", "Planner", "Tasks", "Habits", "Routines", "Projects", "Weekly Reset", "Your Year", "Life Wheel", "Goals", "Bucket List", "Challenges", "Meals", "Money", "Learning", "Travel", "Household", "People", "Personalization", "Navigation"];
const list = only ? only.split(",") : all;
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ reducedMotion: "reduce" });
const base = await ctx.newPage();
const url = "http://localhost:5199/";
await base.goto(url);
await base.locator("h1").waitFor();
await seed(base);
let bad = 0;
await Promise.all(
	widths.split(",").map(async (w) => {
		const page = await ctx.newPage();
		await page.setViewportSize({ width: +w, height: 1000 });
		page.on("pageerror", (e) => (bad++, console.log("ERROR", w, e.message)));
		page.on("console", (m) => m.type() === "error" && (bad++, console.log("CONSOLE", w, m.text().slice(0, 300))));
		for (const name of list) {
			await page.goto(`${url}?${w}#${name}`);
			await page.locator("h1").first().waitFor();
			await page.waitForTimeout(1200);
			await page.screenshot({ path: `${out}/${name.replaceAll(" ", "")}-${w}.png`, fullPage: true });
			const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			if (wide > 0) bad++, console.log("OVERFLOW", name, w, wide);
			await page.addScriptTag({ content: axe.source });
			const v = await page.evaluate(async () => (await axe.run()).violations.map((x) => `${x.id} ×${x.nodes.length} ${x.nodes[0].target} ${x.nodes[0].any[0]?.message?.slice(0, 160) || ""}`));
			for (const s of v) bad++, console.log("AXE", name, w, s);
		}
	}),
);
console.log(bad ? `${bad} issues` : "clean");
await browser.close();
