import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4335, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage();
	page.setDefaultTimeout(4500);
	page.on("pageerror", console.error);
	const btn = (name) => page.getByRole("button", { name, exact: true }),
		click = (name) => btn(name).click(),
		field = (name) => page.getByLabel(name, { exact: true }),
		fill = (name, v) => field(name).fill(v),
		option = (name, v) =>
			page.getByRole("combobox", { name, exact: true }).selectOption(v),
		see = (text) => page.getByText(text, { exact: typeof text === "string" }).first().waitFor();
	await page.goto("http://127.0.0.1:4335/#Goals");
	await click("New goal");
	await fill("Title", "Design studio");
	await fill("Manual progress (%)", "35");
	await click("Save goal");
	await see("35%");
	await click("Design studio");
	await click("Add milestone");
	await fill("Milestone title", "Learn tools");
	await click("Complete milestone");
	await click("Add milestone");
	await page.getByLabel("Milestone title").last().fill("Open doors");
	await click("Save goal");
	await see("50%");
	await click("Link new task");
	await fill("Title", "Studio task");
	await click("Save task");
	await see("Studio task · To do");
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.context().setOffline(true);
	await page.reload();
	await see("50%");
	console.log("Goal progress, link and offline reload passed");
	await click("Challenges");
	await click("New challenge");
	await fill("Title", "Daily walk");
	const today = await field("Start date").inputValue();
	await click("Save challenge");
	await click("Daily walk today");
	await see(/1 of 30 days · 29 to go · current 1, longest 1/);
	await page.reload();
	await see(/1 of 30 days · 29 to go · current 1, longest 1/);
	console.log("Challenge calendar, streak and persistence passed");

	await click("Life wheel");
	for (const title of ["Health", "Travel", "Career"]) {
		await click("New category");
		await fill("Title", title);
		await click("Save area");
		await click(`Rate ${title}`);
		await fill("Satisfaction", "4");
		await fill("Importance", "9");
		await click("Save rating");
	}
	await page.locator(".radar").waitFor();
	await see("High importance, low satisfaction");
	await click("Manage categories");
	await click("Move Career up");
	await page.locator(".entry .subject").nth(1).filter({ hasText: "Career" }).waitFor();
	await page.reload();
	await click("Manage categories");
	await page.locator(".entry .subject").nth(1).filter({ hasText: "Career" }).waitFor();
	console.log(
		"Radar, importance flag, reordering and offline rating history passed",
	);

	assert.equal(await btn("Vision board").count(), 0);
	await page.goto("http://127.0.0.1:4335/#Vision%20Board");
	await btn("Upload your vision board").waitFor();
	const upload = page.locator(".homePicture input[type=file]");
	await upload.setInputFiles("public/512.png");
	const photo = page.locator(".homePicture img");
	await photo.waitFor();
	const share = () =>
		page.locator(".homePicture .frame").evaluate((el) =>
			Math.round((100 * el.clientWidth) / el.parentElement.clientWidth),
		);
	assert.equal(await share(), 100);
	const corner = page.locator(".homePicture .corner");
	await corner.scrollIntoViewIfNeeded();
	const spot = await corner.boundingBox();
	await page.mouse.move(spot.x + 16, spot.y + 16);
	await page.mouse.down();
	await page.mouse.move(spot.x - 184, spot.y, { steps: 6 });
	await page.mouse.up();
	const dragged = await share();
	assert(dragged < 75 && dragged > 40, `dragged to ${dragged}%`);
	await page.waitForTimeout(300);
	await page.reload();
	await photo.waitFor();
	assert.equal(await share(), dragged);
	await page.getByLabel("Size").press("ArrowRight");
	await page.waitForTimeout(800);
	await page.reload();
	await photo.waitFor();
	assert.equal(await share(), dragged + 1);
	await upload.setInputFiles("public/192.png");
	await page.waitForFunction(
		() => document.querySelector(".homePicture img")?.naturalWidth === 192,
	);
	assert.equal(await share(), dragged + 1);
	page.once("dialog", (d) => d.accept());
	await click("Remove");
	await btn("Upload your vision board").waitFor();
	await upload.setInputFiles("public/512.png");
	await photo.waitFor();
	console.log("Home picture upload, resize, change, remove and offline reload passed");
	await click("Bucket list");
	await click("New bucket item");
	await fill("Title", "Lisbon");
	await fill("Estimated cost (INR)", "100.05");
	await option("Status", "Completed");
	await fill("Memories", "Riverside");
	await field("Cover image").setInputFiles("public/192.png");
	await page.locator("dialog img").waitFor();
	await field("Memory photo").setInputFiles("public/192.png");
	await btn("Remove photo").scrollIntoViewIfNeeded();
	await page.locator("dialog img").nth(1).waitFor();
	await click("Save bucket");
	await click("Completed");
	await page.getByText("Memories · 1 photo").click();
	await see("Riverside");
	await page.locator("details img").waitFor();
	console.log("Bucket completion, cost, cover and memory photo passed");

	await click("Reset");
	await fill("Wins", "Studio planning");
	await click("Save weekly review");
	await see("Review saved on this device.");
	await page.reload();
	await page.locator("summary").filter({ hasText: "Weekly review" }).click();
	await see("Wins — Studio planning");
	await page
		.getByText("Studio task", { exact: false })
		.filter({ hasText: "Reschedule" })
		.first()
		.click();
	await fill("Scheduled date", today);
	await click("Save task");
	await page.locator("summary").filter({ hasText: "See the figures" }).click();
	await see("Open · Studio task");
	console.log("Weekly snapshot, reflection and rescheduling passed");
	await click("Your year");
	await page.locator("main").getByRole("button", { name: "Plan", exact: true }).click();
	await field("Design studio · 50%").check();
	await fill("Q1", "Portfolio");
	await click("Add date");
	await fill("Entry title", "Exhibition");
	await fill("Entry date", today);
	await fill("Annual achievements", "First exhibit");
	await click("Save year plan");
	await see("Plan saved.");
	await page.reload();
	await page.locator(".monthCards").getByText("Exhibition").waitFor();
	await page.locator("main").getByRole("button", { name: "Plan", exact: true }).click();
	assert.equal(
		await page.getByRole("textbox", { name: "Q1" }).inputValue(),
		"Portfolio",
	);
	for (const period of ["Monthly", "Quarterly", "Annual"]) {
		await click(period);
		await fill("Lessons", `Test ${period}`);
		await click(`Save ${period.toLowerCase()} review`);
		await see("Review saved on this device.");
	}
	await page.reload();
	await click("Annual");
	await page.locator("summary").filter({ hasText: "Annual review" }).click();
	await see("Lessons — Test Annual");
	console.log(
		"Year plan, dates, linked goal, quarterly objectives and three saved reviews passed",
	);
	await page.addScriptTag({ content: axe.source });
	for (const name of [
		"Goals",
		"Challenges",
		"Life wheel",
		"Bucket list",
		"Reset",
		"Your year",
	]) {
		await page.setViewportSize({ width: 1366, height: 850 });
		await page
			.getByRole("navigation")
			.getByRole("button", { name, exact: true })
			.click();
		await page.getByRole("heading", { name, exact: true }).first().waitFor();
		for (const width of [1366, 820, 375, 320]) {
			await page.setViewportSize({ width, height: 850 });
			await page.screenshot({
				path: `artifacts/v${name.replaceAll(" ", "")}${width}.png`,
			});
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

	await page.setViewportSize({ width: 1366, height: 850 });
	await click("Home");
	await click("Customize");
	await page
		.locator("main")
		.getByRole("button", { name: "Challenges", exact: true })
		.click();
	await click("Done");
	await photo.waitFor();
	await page
		.locator("main")
		.getByRole("button", { name: /Design studio.*50%/ })
		.click();
	await click("Cancel");
	await click("Daily walk today");
	await btn("Daily walk today").and(page.locator("[aria-pressed=false]")).waitFor();
	await click("Plan");
	await click("Day");
	await page
		.locator(".block")
		.filter({ hasText: "Daily walk" })
		.first()
		.click();
	await click("Cancel");
	await click("Goals");
	await click("Design studio");
	await field("Due date").first().fill(today);
	await click("Save goal");
	await page.locator("dialog").waitFor({ state: "detached" });
	await click("Plan");
	await click("Day");
	await click("Milestone · Learn tools");
	await click("Cancel");
	console.log(
		"Home goal and challenge actions and Planner milestones passed",
	);
} finally {
	await browser.close();
	server.httpServer.close();
}
