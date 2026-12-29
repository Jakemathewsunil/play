import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
	configFile: false,
	preview: { host: "127.0.0.1", port: 4328, strictPort: true },
});
try {
	const browser = await chromium.launch({ channel: "chrome" });
	try {
		const page = await browser.newPage();
		await page.goto("http://127.0.0.1:4328");
		await page
			.getByRole("heading", { name: "Play" })
			.waitFor({ timeout: 5000 });
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.context().setOffline(true);
		await page.reload();
		await page
			.getByRole("heading", { name: "Play" })
			.waitFor({ timeout: 5000 });
		assert.equal(await page.locator("select").count(), 0);
		assert.equal(await page.getByText(/Prototype/).count(), 0);
		console.log("Fresh production profile stays locked online and offline");
	} finally {
		await browser.close();
	}
} finally {
	server.httpServer.close();
}
