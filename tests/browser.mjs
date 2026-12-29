import { preview } from "vite";
import { chromium } from "playwright";
import axe from "axe-core";
import assert from "node:assert/strict";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4327, strictPort: true },
});
try {
	const browser = await chromium.launch({ channel: "chrome" });
	try {
		const page = await browser.newPage({ reducedMotion: "reduce" });
		page.setDefaultTimeout(5000);
		page.on("pageerror", (e) => console.error(e));
		await page.goto("http://127.0.0.1:4327/#Calendar");
		await page.getByLabel("Week starts on").selectOption("0");
		await page.waitForFunction(() =>
			document.querySelector(".week")?.textContent.startsWith("Sun"),
		);
		await page.reload();
		assert.equal(await page.getByLabel("Week starts on").inputValue(), "0");
		await page.addScriptTag({ content: axe.source });
		for (const [width, height] of [
			[1440, 900],
			[820, 1180],
			[1024, 768],
			[375, 812],
			[320, 640],
		]) {
			await page.setViewportSize({ width, height });
			await page.screenshot({ path: `artifacts/${width}.png` });
			assert(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
			const issues = await page.evaluate(async () =>
				(await window.axe.run()).violations.map((x) => [
					x.id,
					x.nodes[0].target,
				]),
			);
			console.log(width, issues);
			assert.deepEqual(issues, []);
		}
		await page.setViewportSize({ width: 1024, height: 768 });
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.context().setOffline(true);
		await page.reload();
		await page
			.getByRole("button", { name: "Categories", exact: true })
			.press("Enter");
		await page.getByRole("textbox").fill("Reading");
		await page.getByRole("textbox").press("Enter");
		await page.getByLabel("Delete Reading").waitFor();
		await page.reload();
		await page.getByRole("button", { name: "Categories", exact: true }).click();
		await page.getByLabel("Rename Reading").click();
		await page.getByRole("textbox").fill("Books");
		await page.getByRole("textbox").press("Enter");
		await page.getByLabel("Delete Books").click();
		await page.getByText("No categories yet.").waitFor();
		const go = async (name) =>
			page
				.getByRole("group", { name: "Settings pages" })
				.getByRole("button", { name, exact: true })
				.click();
		await go("Personalization");
		await page.getByLabel("Currency").selectOption("EUR");
		await go("Navigation");
		await page.getByLabel("Pin Storage").click();
		await page.locator(".favorites").getByText("Storage").waitFor();
		await page.getByLabel("Hide Calendar").click();
		await page.getByLabel("Show Calendar").waitFor();
		await page.getByLabel("Move Categories up").click();
		console.log("Opening storage");
		await go("Storage");
		await page.getByLabel("Add a file").setInputFiles({
			name: "sample.pdf",
			mimeType: "application/pdf",
			buffer: Buffer.from("%PDF-1.7 test"),
		});
		await page.getByLabel("Download sample.pdf").waitFor();
		await page.reload();
		await page.getByLabel("Download sample.pdf").waitFor();
		const download = page.waitForEvent("download");
		await page.getByLabel("Download sample.pdf").click();
		assert.equal((await download).suggestedFilename(), "sample.pdf");
		page.once("dialog", (d) => d.accept());
		await page.getByLabel("Delete sample.pdf").click();
		await page.getByText("No private files yet.").waitFor();
		await go("Personalization");
		assert.equal(await page.getByLabel("Currency").inputValue(), "EUR");
		await page.addScriptTag({ content: axe.source });
		for (const name of [
			"Storage",
			"Navigation",
			"Account",
			"Synchronization",
			"Categories",
			"Personalization",
		]) {
			await go(name);
			await page.getByRole("heading", { name, exact: true }).waitFor();
			assert(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
			assert.deepEqual(
				await page.evaluate(async () =>
					(await window.axe.run()).violations.map((v) => v.id),
				),
				[],
			);
		}
		await page.screenshot({ path: "artifacts/mobile.png" });
		console.log("Offline preferences, navigation, files and axe passed");
	} finally {
		await browser.close();
	}
} finally {
	server.httpServer.close();
}
