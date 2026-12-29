import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4338, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage();
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	const btn = (name) => page.getByRole("button", { name, exact: true }),
		click = (name) => btn(name).click(),
		field = (name) => page.getByLabel(name, { exact: true }),
		fill = (name, v) => field(name).fill(v),
		option = (name, v) =>
			page.getByRole("combobox", { name, exact: true }).selectOption(v),
		see = (text) => page.getByText(text, { exact: true }).first().waitFor();

	await page.goto("http://127.0.0.1:4338/#Learning");
	await click("New skill");
	await fill("Name", "Painting");
	await fill("Progress (%)", "35");
	await fill("Target proficiency", "Intermediate");
	await click("Save skill");
	await see("35%");
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.context().setOffline(true);
	await page.reload();
	await click("Painting");
	await option("Status", "Completed");
	await click("Save skill");
	await see("100%");
	await click("Painting");
	await page.getByText(/35% · Active/).waitFor();
	await option("Status", "Archived");
	await click("Save skill");
	await click("Practising");
	assert.equal(await btn("Painting").count(), 0);
	await click("Archived");
	await click("Painting");
	await option("Status", "Active");
	await fill("Progress (%)", "60");
	await click("Save skill");
	await see("60%");
	console.log(
		"Skill history, completion, archive, reopen and offline restart passed",
	);
	assert.equal(await btn("Notes").count(), 0);
	await page.goto("http://127.0.0.1:4338/#Knowledge%20Base/new");
	await page.getByRole("heading", { name: /^Good / }).waitFor();
	console.log("Notes are gone and old links open Home");
	await click("Home");
	await click("Customize");
	await page
		.locator("main")
		.getByRole("button", { name: "Learning", exact: true })
		.click();
	await click("Done");
	await page.getByRole("button", { name: /Painting.*60%/ }).click();
	await btn("Save skill").waitFor();
	await click("Cancel");
	console.log("Learning widget passed");
	await page.addScriptTag({ content: axe.source });
	for (const name of ["Learning"]) {
		await page.setViewportSize({ width: 1366, height: 850 });
		await click(name);
		await page.getByRole("heading", { name, exact: true }).first().waitFor();
		for (const width of [1366, 820, 375, 320]) {
			await page.setViewportSize({ width, height: 850 });
			await page.evaluate(() => window.scrollTo(0, 0));
			await page.screenshot({ path: `artifacts/k${name}${width}.png` });
			assert(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
				name + width,
			);
			if (width === 375) {
				const issues = await page.evaluate(async () =>
					(await window.axe.run()).violations.map((v) => [
						v.id,
						v.nodes[0].target,
					]),
				);
				console.log(name, issues);
				assert.deepEqual(issues, []);
			}
		}
	}
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
	server.httpServer.close();
}
