import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4329, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage();
	page.setDefaultTimeout(3500);
	page.on("pageerror", console.error);
	const btn = (name) => page.getByRole("button", { name, exact: true }),
		click = (name) => btn(name).click(),
		field = (name) => page.getByLabel(name, { exact: true }),
		fill = (name, v) => field(name).fill(v);
	await page.goto("http://127.0.0.1:4329/#Projects");
	await click("New project");
	await fill("Title", "Studio launch");
	await page.getByText("Milestones · 0").click();
	await click("Add milestone");
	await fill("Step title", "Publish");
	await click("Save project");
	await btn("Studio launch").click();
	await click("New task");
	await fill("Title", "Review sketches");
	await page.getByRole("combobox", { name: "Priority" }).selectOption("High");
	await click("Save task");
	await click("Publish");
	await page.getByText("Milestones · 1/1").waitFor();
	await click("Board");
	await page
		.locator(".handle")
		.dragTo(page.getByRole("region", { name: "In progress" }));
	await page
		.getByRole("region", { name: "In progress" })
		.getByLabel("Complete Review sketches")
		.waitFor();
	await field("Status of Review sketches").selectOption("Completed");
	await page.getByText(/1 of 1 tasks · 100%/).waitFor();
	await click("Tasks");
	await click("Completed");
	await click("Reopen Review sketches");
	await click("Inbox");
	await btn("Complete Review sketches").waitFor();
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.context().setOffline(true);
	await page.reload();
	await btn("Complete Review sketches").waitFor();
	console.log("Task, board, progress and offline reload passed");

	await click("Plan");
	await click("Day");
	const now = await page.locator(".nowLine").first().boundingBox();
	assert(now.height < 3, "The current time must be a thin line");
	const today = await page.evaluate(() => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }));
	await page.getByRole("button", { name: /^Inbox/ }).click();
	await page.locator(".entry", { hasText: "Review sketches" }).first().locator(".handle").hover();
	await page.mouse.down();
	const box = await btn(`Add event ${today} 08:00`).boundingBox();
	await page.mouse.move(box.x + 40, box.y + 20, { steps: 16 });
	await page.mouse.up();
	await page.locator(".block").first().click();
	await click("+15 min");
	await page.getByText("75 min").waitFor();
	await page.locator(".grip").scrollIntoViewIfNeeded();
	const grip = await page.locator(".grip").boundingBox();
	await page.mouse.move(grip.x + 32, grip.y + 3);
	await page.mouse.down();
	await page.mouse.move(grip.x + 32, grip.y + 25, { steps: 6 });
	await page.mouse.up();
	await page.getByText("105 min").waitFor();
	await click("Unschedule");
	await page.getByText("Unscheduled · 1").waitFor();
	await click("New event");
	await fill("Title", "Focus");
	await fill("Start time · blank for all day", "09:00");
	await page.getByRole("combobox", { name: "Repeat" }).selectOption("Daily");
	await click("Save event");
	await page.locator(".block").first().click();
	await click("Edit Focus");
	await fill("Title", "Special");
	await click("Save occurrence");
	await click("Week");
	await page.locator(".block").filter({ hasText: "Special" }).waitFor();
	assert.equal(
		await page.locator(".block").count(),
		7 - ((new Date(today).getUTCDay() + 6) % 7),
	);
	await click("Month");
	await page.locator(".month").waitFor();
	await click("Year");
	assert.equal(await page.locator(".mini").count(), 12);
	console.log(
		"Calendar views, drag scheduling, resizing, unscheduling and recurring events passed",
	);

	await click("Habits");
	await click("New habit");
	await fill("Title", "Sketch");
	await click("Save habit");
	await click("Routines");
	await click("New routine");
	await fill("Title", "Morning");
	await field("Sketch").check();
	await click("Save routine");
	await click("Complete routine");
	await btn("Clear today for Sketch").waitFor();
	await click("Habits");
	await page.getByText(/Current 1 · Longest 1/).waitFor();
	await page.locator(".habitGrid .cell[data-now]").click();
	await page.getByText(/Current 0 · Longest 0/).waitFor();
	console.log("Routine, check-in, history and streak updates passed");

	await click("Home");
	const tick = page.locator(".homeGrid .habitGrid .cell[data-now]");
	assert.equal(await page.locator(".homeGrid .habitGrid .cell").count(), 7);
	await tick.click();
	await click("Customize");
	await click("Move Priorities up");
	await click("Done");
	await page.reload();
	await tick.and(page.locator('[aria-pressed="true"]')).waitFor();
	await click("Complete Review sketches");
	await click("Projects");
	await page.getByText("100%").waitFor();
	console.log("Home layout, completion and project projection passed");
	await page.addScriptTag({ content: axe.source });
	for (const name of ["Home", "Tasks", "Projects", "Habits", "Plan"]) {
		await page.setViewportSize({ width: 1366, height: 860 });
		await click(name);
		for (const width of [1366, 820, 375, 320]) {
			await page.setViewportSize({ width, height: 860 });
			await page.screenshot({ path: `artifacts/${name}${width}.png` });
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

	await click("Sidebar");
	await click("Tasks");
	await click("New task");
	await fill("Title", "Repeated");
	await fill("Scheduled date", today);
	await page.getByRole("combobox", { name: "Repeat" }).selectOption("Daily");
	await fill("Repeat until", today);
	await page.screenshot({ path: "artifacts/editor.png" });
	assert(
		await page
			.locator("dialog")
			.evaluate((el) => el.scrollWidth <= el.clientWidth),
	);
	await click("Save task");
	await click("Today");
	await click("Complete Repeated");
	await click("Completed");
	await click("Reopen Repeated");
	await click("Open");
	await page.locator(".subject").filter({ hasText: "Repeated" }).click();
	await click("Unschedule");
	await click("Save occurrence");
	await click("Inbox");
	await btn("Complete Repeated").waitFor();
	await page.locator(".subject").filter({ hasText: "Repeated" }).click();
	page.once("dialog", (d) => d.accept());
	await click("Delete");
	await page.getByText("No tasks here.").waitFor();
	console.log(
		"Mobile navigation and recurring task completion, unschedule and delete passed",
	);
	await click("Sidebar");
	await click("Habits");
	await click("New habit");
	await fill("Title", "Reading");
	await page
		.getByRole("combobox", { name: "Tracking" })
		.selectOption("Duration");
	await fill("Daily target", "30");
	await fill("Unit", "minutes");
	await click("Save habit");
	await fill(`Amount on ${today} for Reading`, "12");
	await click("Log");
	await page.getByText("12 / 30 minutes").waitFor();
	await click("Check in Reading");
	await page.getByText("30 / 30 minutes").waitFor();
	await page.locator(".subject").filter({ hasText: "Reading" }).click();
	await field("Archived").check();
	await click("Save habit");
	await page.locator("dialog").waitFor({ state: "detached" });
	await click("Restore Reading");
	await page.getByText("30 / 30 minutes").waitFor();
	console.log(
		"Duration, custom units, partial progress, archive and restore passed",
	);
	await page.setViewportSize({ width: 1440, height: 900 });
	const boxes = page.getByRole("row", { name: /Reading/ }).locator(".cell");
	const pressed = (i, on) => page.waitForFunction(([i, on]) => {
		const row = [...document.querySelectorAll(".habitGrid tr")].find((r) => r.textContent.includes("Reading"));
		return row?.querySelectorAll(".cell")[i]?.getAttribute("aria-pressed") === on;
	}, [i, on]);
	await page.waitForFunction(() => document.querySelectorAll(".habitGrid .cell").length > 7);
	const last = (await boxes.count()) - 1;
	// The habit started today, so every earlier box is outside its schedule.
	for (const i of [0, last - 7, last - 1]) {
		await boxes.nth(i).click();
		await pressed(i, "true");
		await boxes.nth(i).click();
		await pressed(i, "false");
	}
	await boxes.nth(last - 7).click();
	await pressed(last - 7, "true");
	await page.evaluate(() => { location.hash = "Your Year"; });
	const past = await page.evaluate((s) => new Date(Date.parse(s) - 7 * 864e5).toISOString().slice(0, 10), today);
	if (past.slice(0, 4) === today.slice(0, 4)) {
		await click("Reading");
		await page.waitForFunction(() => document.querySelectorAll('.heatYear i[data-n="4"]').length === 2);
	}
	console.log("Your year shows checks from before the habit started");
	await page.locator(".navItem[title=Plan]").click();
	await click("Week");
	assert.equal(await boxes.count(), 7);
	for (const box of await boxes.all())
		assert.equal(await box.isDisabled(), (await box.getAttribute("data-now")) === null);
	await click("Previous");
	await page.waitForFunction(() => document.querySelectorAll('.habitGrid .cell[aria-pressed="true"]').length === 1);
	assert.equal(await boxes.and(page.locator(":enabled")).count(), 0);
	await click("Today");
	await page.locator(".weekGrid .dayHead[aria-current]").waitFor();
	console.log("Habits page takes any day, Plan is locked and shows the same checks");
	await click("Add task " + (await page.locator(".weekGrid .dayHead[aria-current]").getAttribute("aria-label")));
	await fill("Title", "Pay the plumber");
	await page.getByRole("combobox", { name: "Priority" }).selectOption("High");
	await click("Save task");
	const top = page.locator(".card", { hasText: "Top priorities" });
	await top.getByRole("button", { name: "Complete Pay the plumber" }).click();
	await top.getByText("Pay the plumber").waitFor({ state: "detached" });
	console.log("A checked task leaves Top priorities");
} finally {
	await browser.close();
	server.httpServer.close();
}
