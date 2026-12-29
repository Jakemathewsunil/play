import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
	configFile: false,
	preview: { port: 4349, host: "127.0.0.1", strictPort: true },
	plugins: [
		{
			name: "pages-index-redirect",
			configurePreviewServer(s) {
				s.middlewares.use((req, res, next) => {
					if (req.url === "/index.html") {
						res.writeHead(301, { Location: "/" });
						res.end();
						return;
					}
					next();
				});
			},
		},
	],
});
try {
	const browser = await chromium.launch({ channel: "chrome" });
	try {
		const p = await browser.newPage();
		p.setDefaultTimeout(8000);
		const url = "http://127.0.0.1:4349/";
		assert.equal(
			(await p.request.get(`${url}index.html`, { maxRedirects: 0 })).status(),
			301,
		);
		await p.goto(url);
		await p.waitForFunction(() => !!navigator.serviceWorker.controller);
		await p.context().setOffline(true);
		await p.reload();
		await p.getByText("Continue with Google").waitFor();
		assert.equal(await p.locator("select").count(), 0);
		console.log("Offline navigation with Pages redirect passed");
	} finally {
		await browser.close();
	}
} finally {
	server.httpServer.close();
}
