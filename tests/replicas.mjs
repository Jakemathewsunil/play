import { readFile } from "node:fs/promises";
import { build, preview } from "vite";
import { fixture } from "./fixture.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const origin = "http://127.0.0.1:4330";
const outDir = "artifacts/replicas";
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:4331";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "public-test-key";
await build({ configFile: false, build: { outDir }, logLevel: "silent" });
execFileSync(process.execPath, ["shell.mjs", outDir]);
const { sql, uid, transfer } = await fixture();
await sql.exec(`set test.uid='${uid}'`);
const server = await preview({
	configFile: false,
	build: { outDir },
	preview: { host: "127.0.0.1", port: 4330, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
	const stored = new Map();
	let interrupt = true;
	let acceptedDuplicates = 0;
	let refreshAttempts = 0;
	async function simulateStorage(route) {
		const req = route.request();
		const path = new URL(req.url()).pathname.split("/play/")[1];
		assert.ok(path.startsWith(`${uid}/file/`));
		if (req.method() === "POST") {
			if (!stored.has(path)) {
				const body = await new Response(req.postDataBuffer(), {
					headers: { "content-type": req.headers()["content-type"] },
				}).formData();
				const file = Array.from(body.values()).find(
					(v) => typeof v !== "string",
				);
				stored.set(path, Buffer.from(await file.arrayBuffer()));
				await sql.query("insert into storage.objects values('play',$1)", [
					path,
				]);
			}
			if (interrupt) return route.abort("connectionreset");
			acceptedDuplicates++;
			return route.fulfill({
				status: 409,
				json: {
					statusCode: "409",
					error: "Duplicate",
					message: "The resource already exists",
				},
			});
		}
		if (req.method() === "GET" && stored.has(path))
			return route.fulfill({
				body: stored.get(path),
				contentType: "image/png",
			});
		return route.abort();
	}
	await import("tsx/esm");
	const { handle: googleHandle } = await import(
		"../supabase/functions/google-calendar/index.ts"
	);
	let googleLinks = "";
	const googleSource = () => {
		const day = new Date()
			.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
			.replaceAll("-", "");
		return `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Family\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART;TZID=Asia/Kolkata:${day}T090000\r\nDTEND;TZID=Asia/Kolkata:${day}T100000\r\nSUMMARY:Piano class\r\nDESCRIPTION:Bring <b>sheet</b> music<img src=x onerror=alert(1)>\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
	};
	async function device(authorized = true) {
		const ctx = await browser.newContext();
		const page = await ctx.newPage();
		page.setDefaultTimeout(6000);
		page.on("pageerror", (e) => console.error(e.message));
		await ctx.route("http://127.0.0.1:4331/**", async (route) => {
			const req = route.request();
			if (req.url().includes("/storage/v1/object/"))
				return simulateStorage(route);
			if (req.url().includes("/auth/v1/token?grant_type=refresh_token")) {
				refreshAttempts++;
				return route.fulfill({
					status: 400,
					json: {
						code: "refresh_token_not_found",
						message: "Invalid Refresh Token",
					},
				});
			}
			if (req.url().endsWith("/functions/v1/google-calendar")) {
				if (!googleLinks) return route.abort();
				const res = await googleHandle(
					new Request(req.url(), {
						method: "POST",
						headers: { authorization: "Bearer me", apikey: "key" },
						body: req.postData(),
					}),
					(n) => (n === "SUPABASE_URL" ? "https://db.example" : googleLinks),
					async (to) =>
						String(to).startsWith("https://db.example")
							? Response.json(true)
							: new Response(googleSource()),
				);
				return route.fulfill({ status: res.status, json: await res.json() });
			}
			if (req.url().includes("logout")) return route.fulfill({ status: 204 });
			if (req.url().endsWith("/play_owner"))
				return route.fulfill({ json: authorized });
			if (req.url().endsWith("/play_sync")) {
				if (
					!["Bearer fixture", "Bearer renewed"].includes(
						req.headers().authorization,
					)
				)
					return route.fulfill({
						status: 401,
						json: { message: "Sign in required" },
					});
				const { cursor_version, mutation } = req.postDataJSON();
				return route.fulfill({
					json: await transfer(cursor_version, mutation),
				});
			}
			return route.abort();
		});
		await page.goto(origin);
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.evaluate(
			(id) =>
				localStorage.setItem(
					"sb-127-auth-token",
					JSON.stringify({
						access_token: "fixture",
						refresh_token: "fixture",
						expires_at: Math.floor(Date.now() / 1000) + 3600,
						user: { id },
					}),
				),
			uid,
		);
		await page.reload();
		return page;
	}
	const callback = await browser.newPage();
	callback.setDefaultTimeout(6000);
	const deniedParams =
		"error=access_denied&error_code=&error_description=Private+workspace";
	for (const suffix of [
		`?${deniedParams}#${deniedParams}&sb=`,
		`#${deniedParams}`,
	]) {
		await callback.goto("about:blank");
		await callback.goto(`${origin}/${suffix}`);
		await callback.getByText(/doesn’t have access/).waitFor();
		assert.equal(callback.url(), `${origin}/`);
		assert.equal(await callback.getByRole("navigation").count(), 0);
		assert(await callback.getByText("Continue with Google").isEnabled());
	}
	await callback.goto(
		`${origin}/?error=access_denied&error_description=untrusted-text`,
	);
	await callback.getByText(/sign-in didn’t finish/).waitFor();
	assert.equal(await callback.getByText("untrusted-text").count(), 0);
	assert.equal(callback.url(), `${origin}/`);
	await callback.reload();
	await callback.getByText(/Sign in with the Google account/).waitFor();
	await callback.close();
	console.log("Denied and cancelled sign-in, clean URL and reload passed");
	const denied = await device(false);
	await denied.getByText(/doesn’t have access/).waitFor();
	const a = await device(),
		b = await device();
	const go = async (p, name) => {
		const button = (place) =>
			place.getByRole("button", { name, exact: true }).click();
		if (["Categories", "Account", "Synchronization", "Storage", "Navigation", "Calendar"].includes(name)) {
			await p.getByRole("button", { name: "Settings", exact: true }).click();
			await button(p.getByRole("group", { name: "Settings pages" }));
		} else await button(p.getByRole("navigation"));
	};
	const synced = (p) => p.getByText("Synced", { exact: true }).waitFor();
	await synced(a);
	await synced(b);
	await a.context().setOffline(true);
	await go(a, "Categories");
	await a.getByRole("textbox").fill("Offline test");
	await a.getByRole("textbox").press("Enter");
	await a.getByLabel("Rename Offline test").waitFor();
	await a.reload();
	await a.getByLabel("Rename Offline test").waitFor();

	await go(a, "Account");
	const warning = a.waitForEvent("dialog");
	const click = a.getByText("Sign out").click();
	const dialog = await warning;
	assert.match(dialog.message(), /Unsynced changes/);
	await dialog.dismiss();
	await click;
	await a.context().setOffline(false);
	await synced(a);
	await go(b, "Synchronization");
	await b.getByText("Sync now").click();
	await b.waitForTimeout(600);
	await go(b, "Categories");
	await b.getByLabel("Rename Offline test").waitFor();
	await b.getByLabel("Delete Offline test").click();
	await b.getByText("No categories yet.").waitFor();
	await synced(b);
	await go(a, "Synchronization");
	await a.getByText("Sync now").click();
	await a.waitForTimeout(600);
	await go(a, "Categories");
	await a.getByText("No categories yet.").waitFor();
	await go(a, "Account");
	await synced(a);
	// Lose the acknowledgement after Storage has accepted the complete file.
	await go(b, "Storage");
	await b.getByLabel("Add a file").setInputFiles("public/192.png");
	await b.getByText(/Sync failed/).waitFor();
	assert.equal(stored.size, 1);
	assert.equal(
		(await transfer(0, null)).changes.filter((r) => r.id.startsWith("file/"))
			.length,
		0,
	);
	await b.context().setOffline(true);
	await b.reload();
	await b.getByLabel("Download 192.png").waitFor();
	interrupt = false;
	await b.context().setOffline(false);
	await synced(b);
	assert.ok(acceptedDuplicates > 0);
	assert.equal(stored.size, 1);
	assert.equal(
		(await transfer(0, null)).changes.filter((r) => r.id.startsWith("file/"))
			.length,
		1,
	);
	await go(a, "Storage");
	await a.getByLabel("Download 192.png").waitFor();
	const downloaded = a.waitForEvent("download");
	await a.getByLabel("Download 192.png").click();
	assert.deepEqual(
		await readFile(await (await downloaded).path()),
		await readFile("public/192.png"),
	);
	console.log(
		"Interrupted upload, restart, duplicate response and independent byte comparison passed",
	);

	await a.context().setOffline(true);
	await go(a, "Tasks");
	await a.getByRole("button", { name: "New task" }).click();
	await a.getByLabel("Title", { exact: true }).fill("Cross-device task");
	await a.getByText(/Attachments ·/).click();
	await a.getByLabel("192.png", { exact: true }).check();
	await a.getByText("Save task").click();
	await a.getByLabel("Complete Cross-device task").waitFor();
	await a.reload();
	await a.getByLabel("Complete Cross-device task").waitFor();
	await a.context().setOffline(false);
	await synced(a);
	await go(b, "Synchronization");
	await b.getByText("Sync now").click();
	await go(b, "Tasks");
	await b.getByLabel("Complete Cross-device task").click();
	await b.getByText("No tasks here.").waitFor();
	await synced(b);
	await go(a, "Synchronization");
	await a.getByText("Sync now").click();
	await go(a, "Tasks");
	await a.getByRole("button", { name: "Completed", exact: true }).click();
	await a.getByLabel("Reopen Cross-device task").waitFor();
	console.log("Offline task and completion crossed replicas");
	await a.context().setOffline(true);
	await go(a, "Meals");
	await a.getByText("New meal", { exact: true }).click();
	await a.getByLabel("Title", { exact: true }).fill("Shared toast");
	await a.getByText("Save meal", { exact: true }).click();
	await a.getByText("Shared toast", { exact: true }).first().waitFor();
	await a.reload();
	await a.getByText("Shared toast", { exact: true }).first().waitFor();
	await a.context().setOffline(false);
	await synced(a);
	await go(b, "Synchronization");
	await b.getByText("Sync now").click();
	await go(b, "Meals");
	await b.getByText("Shared toast", { exact: true }).first().waitFor();
	console.log("Offline meal survived restart and crossed replicas");
	await a.context().setOffline(true);
	await go(a, "Learning");
	await a.getByRole("button", { name: "New skill", exact: true }).click();
	await a.getByLabel("Name", { exact: true }).fill("Shared skill");
	await a.getByText("Save skill", { exact: true }).click();
	await a.getByRole("button", { name: "Shared skill", exact: true }).waitFor();
	await go(a, "Navigation");
	await a.getByLabel("Move Tasks up", { exact: true }).click();
	await a.locator(".organize").nth(1).getByText("Tasks", { exact: true }).waitFor();
	await a.reload();
	await a.locator(".organize").nth(1).getByText("Tasks", { exact: true }).waitFor();
	await a.context().setOffline(false);
	await synced(a);
	const saved = (await transfer(0, null)).changes.find((r) => r.id === "order");
	assert.equal(saved.value.split(",").length, 25);
	await go(b, "Synchronization");
	await b.getByText("Sync now").click();
	await go(b, "Learning");
	await b.getByRole("button", { name: "Shared skill", exact: true }).waitFor();
	console.log("Offline skill and page order crossed replicas");
	await go(a, "Calendar");
	await a.getByText("Not connected yet.").waitFor();
	await a.getByRole("button", { name: "Check now" }).click();
	await a.getByRole("alert").getByText(/Couldn’t reach Google/).waitFor();
	await synced(a);
	googleLinks = "none yet";
	await a.getByRole("button", { name: "Check now" }).click();
	await a.getByText(/link hasn’t been added/).waitFor();
	googleLinks =
		"https://calendar.google.com/calendar/ical/x/private-1/basic.ics";
	await a.getByRole("button", { name: "Check now" }).click();
	await a.getByText("Family", { exact: true }).waitFor();
	await a.context().setOffline(true);
	await a.reload();
	await go(a, "Plan");
	const piano = a.getByRole("button", { name: /Piano class/ }).first();
	assert.equal(await piano.getAttribute("draggable"), "false");
	await piano.click();
	await a.getByRole("dialog").getByText("Bring sheet music").waitFor();
	assert.equal(await a.getByRole("dialog").locator("img").count(), 0);
	assert.equal(await a.getByRole("dialog").getByRole("button").count(), 1);
	await a.getByRole("dialog").getByRole("button", { name: "Close" }).click();
	await a.getByLabel("Filters", { exact: true }).click();
	await a.getByRole("button", { name: "Google", exact: true }).click();
	await piano.waitFor({ state: "detached" });
	await go(a, "Home");
	await piano.waitFor();
	await a.context().setOffline(false);
	await synced(a);
	assert(
		!(await transfer(0, null)).changes.some((r) => r.id.startsWith("google")),
	);
	console.log("Google events: setup states, offline, view only and never synced passed");
	await a.context().setOffline(true);
	await go(a, "Goals");
	await a.getByText("New goal", { exact: true }).click();
	await a.getByLabel("Title", { exact: true }).fill("Shared goal");
	await a.getByRole("button", { name: "Add milestone", exact: true }).click();
	await a.getByLabel("Milestone title").fill("Test the link");
	await a.getByText("Save goal").click();
	await a.getByText("Shared goal", { exact: true }).first().waitFor();
	await a.reload();
	await a.getByText("Shared goal", { exact: true }).first().waitFor();
	await a.context().setOffline(false);
	await synced(a);
	await go(b, "Synchronization");
	await b.getByText("Sync now").click();
	await go(b, "Goals");
	await b.getByLabel("Test the link", { exact: true }).click();
	await b.getByText("100%", { exact: true }).first().waitFor();
	await synced(b);
	await go(a, "Synchronization");
	await a.getByText("Sync now").click();
	await go(a, "Goals");
	await a.getByText("100%", { exact: true }).first().waitFor();
	console.log("Offline goal and milestone completion crossed replicas");
	// Exercise review sync without writing to the hosted workspace.
	await import("tsx/esm");
	const { make, checkKey } = await import("../src/vision/model.ts");
	const { fresh, child } = await import("../src/product.ts");
	const today = new Date().toLocaleDateString("sv-SE", {
		timeZone: "Asia/Kolkata",
	});
	const habit = { ...fresh("habit", today), title: "Read daily" };
	const challenge = make("challenge", today, { title: "Walk daily" });
	const area = make("area", today, { title: "Health" });
	const examples = [
		habit,
		challenge,
		area,
		{ ...fresh("project", today), title: "Studio" },
		make("bucket", today, {
			title: "Visit Japan",
			completed: today,
			status: "Completed",
		}),
		make("rating", today, {
			title: "Health",
			date: today,
			area: area.id,
			score: 4,
		}),
	];
	const seed = (id, value) =>
		transfer(0, { id, value, version: 0, key: crypto.randomUUID() });
	for (const item of examples) await seed(item.id, JSON.stringify(item));
	await seed(child("log", habit, today), "1");
	await seed(checkKey(challenge, today), "1");
	await go(b, "Synchronization");
	await b.getByText("Sync now").click();
	await go(b, "Your year");
	const periods = ["Monthly", "Quarterly", "Annual"];
	for (const period of periods) {
		await b.getByRole("button", { name: period, exact: true }).click();
		await b
			.locator(".figures")
			.first()
			.getByText(/Walk daily/)
			.waitFor();
		await b.getByLabel("Wins", { exact: true }).fill(`${period} reflection`);
		await b
			.getByText(`Save ${period.toLowerCase()} review`, { exact: true })
			.click();
		await b.getByText("Review saved on this device.").waitFor();
		await synced(b);
	}
	await go(a, "Synchronization");
	await a.getByText("Sync now").click();
	await go(a, "Your year");
	for (const offline of [false, true]) {
		if (offline) {
			await a.context().setOffline(true);
			await a.reload();
		}
		for (const period of periods) {
			await a.getByRole("button", { name: period, exact: true }).click();
			const entry = a
				.locator("details")
				.filter({ hasText: `${period} review ·` });
			await entry.locator("summary").click();
			await entry
				.getByText(`Wins — ${period} reflection`, { exact: true })
				.waitFor();
			assert.equal(await entry.getByText(/Wins — .* reflection/).count(), 1);
			if (period === "Annual") {
				const lines = await entry.locator(".figures").innerText();
				for (const title of [
					"Shared goal",
					"Studio",
					"Read daily",
					"Walk daily",
					"Visit Japan",
					"Health",
				])
					assert.ok(lines.includes(title), title);
			}
		}
	}
	await a.context().setOffline(false);
	await synced(a);
	console.log(
		"Three independent review reflections and annual inputs crossed replicas and survived offline reload",
	);
	// Expire only the isolated browser fixture, with an edit still in its outbox.
	await b.context().setOffline(true);
	await go(b, "Categories");
	await b.getByRole("textbox").fill("Awaiting renewal");
	await b.getByRole("button", { name: "Add", exact: true }).click();
	await b.getByLabel("Rename Awaiting renewal").waitFor();
	await b.evaluate(() => {
		const key = "sb-127-auth-token";
		const session = JSON.parse(localStorage.getItem(key));
		session.expires_at = Math.floor(Date.now() / 1000) - 120;
		localStorage.setItem(key, JSON.stringify(session));
	});
	await b.reload();
	await b.getByLabel("Rename Awaiting renewal").waitFor();
	await b.context().setOffline(false);
	await go(b, "Synchronization");
	await b
		.getByText(/Your session expired/)
		.waitFor({ timeout: 12000 })
		.catch(async (e) => {
			console.log(refreshAttempts, await b.locator("body").innerText());
			throw e;
		});
	await b.getByText("Sign in again").click();
	await b.getByText("Continue with Google").waitFor();
	assert.ok(refreshAttempts > 0);
	assert.equal(
		(await transfer(0, null)).changes.filter(
			(r) => r.value === "Awaiting renewal",
		).length,
		0,
	);
	await b.evaluate(
		(id) =>
			localStorage.setItem(
				"sb-127-auth-token",
				JSON.stringify({
					access_token: "renewed",
					refresh_token: "renewed",
					expires_at: Math.floor(Date.now() / 1000) + 3600,
					user: { id },
				}),
			),
		uid,
	);
	await b.reload();
	await synced(b);
	assert.equal(
		(await transfer(0, null)).changes.filter(
			(r) => r.value === "Awaiting renewal",
		).length,
		1,
	);
	console.log(
		"Expired refresh rejected, local edit preserved, owner reauthentication replayed once",
	);
	const accountAck = a.waitForResponse(
		(r) =>
			r.url().endsWith("/play_sync") &&
			r.request().postDataJSON()?.mutation?.id === "recent" &&
			r.request().postDataJSON().mutation.value.startsWith("Account"),
	);
	await go(a, "Account");
	await accountAck;
	await synced(a);
	a.on("dialog", (d) => d.accept());
	await a.getByText("Sign out").click();
	await a.getByText("Continue with Google").waitFor();
	assert.equal(
		await a.evaluate(
			async () =>
				(await indexedDB.databases()).filter((d) => d.name.startsWith("play:"))
					.length,
		),
		0,
	);
	console.log(
		"Local owner rejection, offline reload, two-profile reconciliation and clear-on-logout passed",
	);
} finally {
	await browser.close();
	server.httpServer.close();
	await sql.close();
}
