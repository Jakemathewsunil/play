import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4351, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	const btn = (name) => page.getByRole("button", { name, exact: true });
	const open = async () => {
		await btn("Money").click();
		await btn("Debts").click();
	};
	const add = async (name) => {
		await btn("Add person").click();
		await page.getByLabel("Name", { exact: true }).fill(name);
		await page.keyboard.press("Enter");
	};
	const say = async (name, text) => {
		await page.getByLabel(`What happened with ${name}`).fill(text);
		await page.keyboard.press("Enter");
		await page.waitForTimeout(200);
	};
	await page.goto("http://127.0.0.1:4351/");
	await open();
	await add("Akash");
	await btn("Akash").waitFor();
	await add("akash");
	await page.getByText("akash is already here.").waitFor();
	await btn("Cancel").click();
	await btn("Akash").click();
	await say("Akash", "Akash owes me 500 for dinner");
	await page.getByLabel("What happened with Akash").fill("Akash paid me 300 back");
	await page.getByText("After this: Owes you ₹200").waitFor();
	await page.keyboard.press("Enter");
	await page.locator(".sub", { hasText: "Akash owes you ₹200 more" }).waitFor();
	// An unclear sentence is not saved until a choice is made.
	await say("Akash", "50");
	await page.getByText("Who did what?").waitFor();
	assert.equal(await page.locator(".debtLine").count(), 2);
	await btn("I paid Akash").click();
	await page.keyboard.press("Enter");
	await page.locator(".sub", { hasText: "Akash owes you ₹250 more" }).waitFor();
	page.once("dialog", (d) => d.accept());
	await btn("Delete You paid Akash ₹50").click();
	await page.locator(".sub", { hasText: "Akash owes you ₹200 more" }).waitFor();
	await page.screenshot({ path: "artifacts/debt-person.png" });
	await btn("Everyone").click();
	await add("Riya");
	await btn("Riya").click();
	await say("Riya", "I borrowed 1.2k from Riya yesterday");
	await btn("Everyone").click();
	await page.reload();
	await open();
	await page.locator(".debtor", { hasText: "Akash owes you ₹200 more" }).waitFor();
	await page.locator(".debtor", { hasText: "You owe Riya ₹1,200" }).waitFor();
	assert.match((await page.locator(".debtTotals").innerText()).replace(/\s+/g, " "), /₹200 .*₹1,200 .*₹1,000 to give/);
	console.log("People, typing and totals passed");
	await page.addScriptTag({ content: axe.source });
	for (const inside of [false, true]) {
		if (inside) {
			await btn("Akash").click();
			await page.getByLabel("What happened with Akash").fill("Akash paid me 100");
		}
		for (const width of [1366, 375, 320]) {
			await page.setViewportSize({ width, height: 850 });
			await page.screenshot({ path: `artifacts/debt${inside ? "-in" : ""}${width}.png` });
			assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `width ${width}`);
		}
		const issues = await page.evaluate(async () =>
			(await window.axe.run()).violations.map((v) => [v.id, v.nodes[0].target]),
		);
		assert.deepEqual(issues, []);
		await page.setViewportSize({ width: 1366, height: 850 });
	}
	page.once("dialog", (d) => d.accept());
	await btn("Remove").click();
	await btn("Riya").waitFor();
	assert.equal(await btn("Akash").count(), 0);
	assert.deepEqual(errors, []);
	console.log("Layout, accessibility and removing passed");
} finally {
	await browser.close();
	server.httpServer.close();
}
