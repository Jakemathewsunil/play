import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4342, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	// Stands in for the browser's speech service.
	await page.addInitScript(() => {
		window.SpeechRecognition = window.webkitSpeechRecognition = class {
			start() {
				window.speech = this;
			}
			stop() {
				this.onend?.();
			}
			abort() {}
		};
	});
	const say = (...parts) =>
		page.evaluate(
			(p) => window.speech.onresult({ results: p.map((t) => [{ transcript: t }]) }),
			parts,
		);
	const box = page.getByLabel("Type it out"),
		shown = page.getByLabel("What Play understood"),
		pressed = (name) =>
			shown.getByRole("button", { name, exact: true, pressed: true }),
		tab = (name) => page.getByRole("button", { name, exact: true }),
		saved = (s) => page.locator(".quick [role=status]").getByText(s).waitFor();
	await page.goto("http://127.0.0.1:4342/#Tasks");
	await box.fill("design for create tomorrow at 6 pm");
	await pressed("Task").waitFor();
	await shown.getByText("Design for create", { exact: true }).waitFor();
	await shown.getByText("18:00").waitFor();
	assert.equal(await page.locator(".entry").count(), 0, "nothing saved yet");
	await box.press("Enter");
	await saved("Task saved: Design for create");
	assert.equal(await box.inputValue(), "");
	await page.locator(".entry", { hasText: "Design for create" }).waitFor();

	await box.fill("make a goal of going to Alaska by June 2030");
	await pressed("Goal").waitFor();
	await box.press("Enter");
	await saved("Goal saved");
	await tab("Goals").click();
	await page.getByRole("main").getByText("Going to Alaska").first().waitFor();

	// A wrong guess can be changed before saving.
	await box.fill("website redesign");
	await shown.getByRole("button", { name: "Project", exact: true }).click();
	await pressed("Project").waitFor();
	await box.press("Enter");
	await saved("Project saved");
	await box.fill("buy milk");
	await pressed("Task").waitFor();
	await box.fill("");
	await tab("Projects").click();
	await page.getByRole("main").getByText("Website redesign").first().waitFor();
	console.log("Typing, preview and saving passed");

	const mic = page.getByRole("button", { name: "Dictate" });
	await mic.click();
	await say("meeting with Rahul");
	await say("meeting with Rahul", "tomorrow at 4 pm");
	await page.waitForFunction(
		() =>
			document.querySelector('[aria-label="Type it out"]').value ===
			"meeting with Rahul tomorrow at 4 pm",
	);
	await pressed("Event").waitFor();
	await mic.click();
	assert.equal(await mic.getAttribute("aria-pressed"), "false");
	await box.press("Enter");
	await saved("Event saved: Meeting with Rahul");
	await mic.click();
	await page.evaluate(() => {
		window.speech.onerror({ error: "not-allowed" });
		window.speech.onend();
	});
	await saved("Allow the microphone");
	console.log("Dictation passed");

	await page.addScriptTag({ content: axe.source });
	await box.fill("pay rent every month on the 1st at 9 am until 31 December 2030, high priority");
	for (const width of [1366, 820, 375, 320]) {
		await page.setViewportSize({ width, height: 850 });
		await page.screenshot({ path: `artifacts/quick${width}.png` });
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
	await page.setViewportSize({ width: 1366, height: 850 });
	await page.goto("http://127.0.0.1:4342/#Home");
	await box.scrollIntoViewIfNeeded();
	await box.fill("dentist appointment friday 5 pm");
	await shown.scrollIntoViewIfNeeded();
	await page.screenshot({ path: "artifacts/quickHome.png" });
	await box.press("Enter");
	await saved("Event saved");
	// The boxes sit between the greeting and the widgets.
	const top = async (s) => (await page.locator(s).first().boundingBox()).y;
	assert((await top("main h1")) < (await top(".homeCapture")));
	assert((await top(".homeCapture")) < (await top(".homeGrid")));
	for (const name of ["Task", "Event", "Spending", "Goal"])
		assert.equal(await page.locator(".head").getByRole("button", { name, exact: true }).count(), 0);
	for (const [hour, part] of [["04:59", "night"], ["05:00", "morning"], ["12:00", "afternoon"], ["18:00", "evening"], ["21:00", "night"]]) {
		await page.clock.setFixedTime(new Date(`2026-12-30T${hour}:00`));
		await page.reload();
		await page.getByRole("heading", { level: 1, name: `Good ${part}` }).waitFor();
	}
	console.log("Layout, accessibility and Home passed");
} finally {
	await browser.close();
	server.httpServer.close();
}
