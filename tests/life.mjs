import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import axe from "axe-core";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4337, strictPort: true },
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
	const title = (v) => fill("Title", v);
	await page.goto("http://127.0.0.1:4337/#Meals");
	await click("New meal");
	await title("Rice bowl");
	const today = await field("Date").inputValue();
	await option("Slot", "Lunch");
	await click("Save meal");
	await btn("Rice bowl").waitFor();
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.context().setOffline(true);
	await page.reload();
	await click("Rice bowl");
	await title("Rice and beans");
	await click("Save meal");
	await btn("Rice and beans").waitFor();
	await click("Next week");
	await page.getByText("Copy meals").click();
	await click("Duplicate previous week");
	await btn("Rice and beans").waitFor();
	await click("Rice and beans");
	page.once("dialog", (d) => d.accept());
	await click("Delete");
	await btn("Rice and beans").waitFor({ state: "detached" });
	await click("Today");
	await btn("Rice and beans").waitFor();
	console.log(
		"Meals create, edit, offline reload, duplicate and delete passed",
	);

	const short = (d) =>
		new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
	const tomorrow = new Date(+new Date(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
	await click("Money");
	await click("New transaction");
	await title("Market");
	await fill("Amount", "100.25");
	await fill("Category", "Food");
	await click("Save transaction");
	await see("-₹100.25");
	await click("Budgets");
	await click("New budget");
	await title("Groceries");
	await fill("Amount", "100");
	await fill("Category", "Food");
	await click("Save budget");
	await page.getByText(/Over by ₹0\.25/).waitFor();
	await click("Savings");
	await click("New savings goal");
	await title("Travel fund");
	await fill("Target amount", "500");
	await click("Save savings goal");
	await click("Add contribution");
	await fill("Amount", "125");
	await click("Save contribution");
	await see("₹125 saved · 25%");
	const money = page.getByRole("navigation").getByRole("button", { name: "Money", exact: true });
	await click("Goals");
	await click("New savings goal");
	await title("Book set");
	await fill("Target amount", "6000");
	await click("Save savings goal");
	const books = page.locator("article").filter({ hasText: "Book set" });
	const put = async (v) => {
		await books.getByLabel("Amount to add to Book set").fill(v);
		await books.getByRole("button", { name: "Add money" }).click();
	};
	await put("0");
	await books.getByRole("alert").waitFor();
	await put("2,000");
	await books.getByText("₹2,000 of ₹6,000").waitFor();
	await books.getByText("33%").waitFor();
	await books.getByText("₹4,000 to go").waitFor();
	await put("3999.99");
	await books.getByText("99%").waitFor();
	await put("0.01");
	await books.getByText("Fully saved").waitFor();
	await page.reload();
	await books.getByText("100%").waitFor();
	await books.getByText("Money added (3)").click();
	await books.getByRole("button", { name: /Edit ₹3,999.99/ }).click();
	await fill("Amount", "1000");
	await click("Save contribution");
	await books.getByText("₹3,000.01 of ₹6,000").waitFor();
	await click("Home");
	await see("₹3,000.01 of ₹6,000 saved");
	await click("Goals");
	await click("Book set");
	page.once("dialog", (d) => d.accept());
	await click("Delete");
	await books.waitFor({ state: "detached" });
	await see("Travel fund");
	await money.click();
	console.log("Savings goal on Goals and Home, adding, editing and deleting passed");
	await click("Bills");
	await click("New bill");
	await title("Rent");
	await fill("Amount", "500");
	await click("Save bill");
	await click("Pay bill Rent");
	await click("Save payment");
	await page.getByText(`Paid · ${short(today)}`).waitFor();
	await click("Overview");
	await see("-₹600.25");
	await click("Bills");
	await click(`Paid · ${short(today)}`);
	await option("Status", "Voided");
	await click("Save payment");
	await btn("Pay bill Rent").waitFor();
	await click("Overview");
	await see("-₹100.25");
	await click("Subscriptions");
	await click("New subscription");
	await title("Music");
	await fill("Amount", "120");
	await click("Save subscription");
	await page.getByText(/₹1,440 annually/).waitFor();
	await click("CSV import");
	const upload = () =>
		field("CSV file").setInputFiles({
			name: "income.csv",
			mimeType: "text/csv",
			buffer: Buffer.from(
				`Date,Amount,Type,Description,Reference\n${today},200,Income,Test income,T01`,
			),
		});
	await upload();
	await click("Confirm import (1)");
	await page.getByText(/Imported 1/).waitFor();
	await upload();
	await page.getByText(/0 ready · 1 duplicates/).waitFor();
	await click("Overview");
	await see("₹99.75");
	console.log(
		"Money totals, budget overspend, savings, bill payment and reversal, subscription and CSV retry passed",
	);

	await click("Travel");
	async function trip(name) {
		await click("New trip");
		await title(name);
		await fill("Destination", "Tokyo");
		await click("Save trip");
		await btn(name).waitFor();
	}
	await trip("Spring");
	await click("Add activity");
	await title("Museum");
	await fill("Time", "12:00");
	await click("Save activity");
	await click("Complete Museum");
	await btn("Reopen Museum").waitFor();
	await click("Add packing item");
	await title("Socks");
	await fill("Quantity", "3");
	await click("Save packing item");
	await click("Pack Socks");
	await see("Packing · 1/1");
	await trip("Summer");
	await click("Copy packing list from Spring");
	await see("Packing · 0/1");
	await see("Packing · 1/1");
	console.log("Itinerary completion and reusable packing passed");
	await click("Household");
	await click("New chore");
	await title("Sweep");
	await option("Repeat", "Daily");
	await click("Save task");
	await btn("Sweep").waitFor();
	await click("Tasks");
	await click("Today");
	await click("Complete Sweep");
	await click("Household");
	await see(`Last completed · ${short(today)} · Next due · ${short(tomorrow)}`);
	await see("History (1)");
	await click("New maintenance");
	await title("Filter");
	await click("Save task");
	await click("Complete Filter");
	await click("Tasks");
	await click("Completed");
	await btn("Reopen Filter").waitFor();
	console.log("Shared chore and maintenance occurrences passed");
	await click("People");
	await click("New person");
	await title("Alex");
	await fill("Relationship", "Neighbour");
	await fill("Birthday", today);
	await fill("Next contact", today);
	await click("Save person");
	await click("Add interaction");
	await title("Coffee");
	await fill("Interaction type", "Visit");
	await click("Save interaction");
	await see(`Last contact · ${short(today)} · Next contact · ${short(today)}`);
	await click("Add meetup");
	await title("Lunch walk");
	await fill("Time", "12:00");
	await click("Save meetup");
	await click("Add gift");
	await title("Book");
	await fill("Cost", "400");
	await click("Save gift");
	await click("Mark purchased");
	await btn("Undo purchase").waitFor();
	await click("Add memory");
	await title("Garden");
	await field("Memory photo").setInputFiles("public/192.png");
	await btn("Remove image").waitFor();
	await click("Save memory");
	await page.locator(".gallery img").waitFor();
	await page.reload();
	await btn("Undo purchase").waitFor();
	await page.locator(".gallery").scrollIntoViewIfNeeded();
	await page.locator(".gallery img").waitFor();
	console.log("Profile, contact, meetup, gift and photo memory passed offline");
	await page.addScriptTag({ content: axe.source });
	for (const name of ["Meals", "Money", "Travel", "Household", "People"]) {
		await page.setViewportSize({ width: 1366, height: 850 });
		await click(name);
		await page.getByRole("heading", { name, exact: true }).first().waitFor();
		for (const width of [1366, 820, 375, 320]) {
			await page.setViewportSize({ width, height: 850 });
			await page.evaluate(() => window.scrollTo(0, 0));
			await page.screenshot({ path: `artifacts/l${name}${width}.png` });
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
	for (const name of ["Money", "Bills", "Trips", "Birthdays"])
		await page
			.locator("main")
			.getByRole("button", { name, exact: true })
			.click();
	await click("Done");
	await see("Lunch · Rice and beans");
	await see("₹99.75");
	await see(`${short(today)} · Alex`);
	await see(`${short(today)} · Spring`);
	await btn("Pay bill Rent").waitFor();
	await click("Plan");
	await click("Day");
	for (const name of [
		"Birthday · Alex",
		"Trip · Spring",
		"Bill · Rent",
		"Lunch walk",
		"Museum",
	])
		await page.locator(".block").filter({ hasText: name }).first().waitFor();
	console.log("Widgets and calendar passed");
	await click("New event");
	await title("Picnic");
	await click("Save event");
	await page.locator("dialog").waitFor({ state: "detached" });
	await click("Goals");
	await click("New goal");
	await title("Reconnect");
	await click("Save goal");
	await btn("Reconnect").first().waitFor();
	await click("Bucket list");
	await click("New bucket item");
	await title("Japan");
	await click("Save bucket");
	await btn("Japan").waitFor();
	await click("Travel");
	await click("Spring");
	await option("Bucket item", { label: "Japan" });
	await field("Image").setInputFiles("public/192.png");
	await btn("Remove image").waitFor();
	await click("Save trip");
	await btn("Bucket list · Japan").waitFor();
	await click("Bucket list");
	await btn("Trip · Spring").waitFor();
	await click("People");
	await click("Alex");
	assert.equal(await field("Relationship goal").count(), 0);
	await click("Cancel");
	await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	await click("CSV import and export");
	const saving = page.waitForEvent("download");
	await click("Export");
	const file = await saving;
	assert.match(file.suggestedFilename(), /^play-people-.*\.csv$/);
	const exported = await readFile(await file.path(), "utf8");
	assert(exported.includes(`Alex,Neighbour,${today}`));
	await click("Import");
	await click("Copy prompt for editing");
	await btn("Prompt copied").waitFor();
	assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Name,Relationship,Birthday/);
	const give = (text) =>
		field("CSV file").setInputFiles({ name: "people.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
	await give("Who,Phone\nSam,1\n");
	await page.getByText(/no Name column/).waitFor();
	await give(`${exported}Bea,Friend,1990-05-06,,+44 20 7946 0000,bea@example.com,"1 High St, Leeds",Tea,,\nCy,,06/05/1990,,,,,,,\n`);
	await see("1 ready · 2 will be skipped");
	await see("Row 2 · Alex · Skipped: Already in People");
	await page.screenshot({ path: "artifacts/people-import.png" });
	await click("Import 1 person");
	await see("Imported 1 person · 2 skipped.");
	await click("Close");
	await btn("Bea").waitFor();
	await page.reload();
	await btn("Bea").waitFor();
	console.log("People CSV export, prompt and import passed");
	const search = page.getByLabel("Search people");
	await search.fill("leeds bea");
	await see("1 of 2 people");
	assert.equal(await btn("Alex").count(), 0);
	await btn("Bea").waitFor();
	await page.screenshot({ path: "artifacts/people-search.png" });
	await search.fill("zzz");
	await see("No one matches “zzz”.");
	await click("New person");
	// The form loads on first use, and the page updates together with it.
	await btn("Cancel").waitFor();
	assert.equal(await search.inputValue(), "");
	await click("Cancel");
	await btn("Alex").waitFor();
	console.log("People search passed");
	await page.getByRole("button", { name: /Garden.*memory/ }).click();
	await option("Linked event", { label: "Picnic" });
	await click("Save memory");
	await btn("Event · Picnic").waitFor();
	assert.deepEqual(errors, []);
	console.log(
		"Trip cover, bidirectional bucket link and memory event passed",
	);
} finally {
	await browser.close();
	server.httpServer.close();
}
