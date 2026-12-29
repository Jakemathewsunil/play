// Fills the local prototype database with made-up sample data for screenshots.
export async function seed(page) {
	await page.evaluate(async () => {
		const P = await import("/src/product.ts"),
			V = await import("/src/vision/model.ts"),
			L = await import("/src/life/model.ts"),
			K = await import("/src/knowledge/model.ts"),
			{ payment } = await import("/src/life/money.ts"),
			{ Local } = await import("/src/local.ts");
		const db = new Local("play-prototype-v2");
		const G = await import("/src/google.ts");
		const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
		const at = (n) => P.add(today, n);
		const ics = (n) => at(n).replaceAll("-", "");
		const G1 = (uid, title, start, end, more = "") => `BEGIN:VEVENT\nUID:${uid}\nSUMMARY:${title}\n${start}\n${end}\n${more}END:VEVENT\n`;
		const timed = (n, t) => `;TZID=Asia/Kolkata:${ics(n)}T${t}00`;
		const shelf = new G.Shelf(G.shelfName(db.name));
		await G.store(shelf, { calendars: [{ id: "demo", version: "1", text: `X-WR-CALNAME:Personal\n${G1("1", "Dentist", `DTSTART${timed(1, "1000")}`, `DTEND${timed(1, "1100")}`, "LOCATION:MG Road\n")}${G1("2", "Team call", `DTSTART${timed(-14, "0800")}`, `DTEND${timed(-14, "0845")}`, "RRULE:FREQ=DAILY\n")}${G1("3", "Goa with friends", `DTSTART;VALUE=DATE:${ics(2)}`, `DTEND;VALUE=DATE:${ics(5)}`)}` }] }, Date.now());
		const put = async (x) => (await db.save(x.id, JSON.stringify(x)), x);
		const item = (k, p) => put({ ...P.fresh(k, today), ...p });
		const mon = P.week(today, 1);
		// pictures
		const photo = async (a, b, i) => {
			const c = document.createElement("canvas");
			c.width = 480; c.height = 640;
			const g = c.getContext("2d"), q = g.createLinearGradient(0, 0, 0, 640);
			q.addColorStop(0, a); q.addColorStop(1, b);
			g.fillStyle = q; g.fillRect(0, 0, 480, 640);
			g.fillStyle = "#ffffff55"; g.beginPath(); g.arc(120 + i * 25, 200, 90, 0, 7); g.fill();
			g.fillStyle = "#00000022"; g.fillRect(0, 440, 480, 200);
			const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.8));
			return db.attach(`sample-${i}.webp`, blob);
		};
		const pal = [["#f0b27a","#8e5a3c"],["#9bb8d3","#3f5f7f"],["#c6d3a5","#5f7342"],["#e8c7c3","#a86b63"],["#d9cfe3","#75618a"],["#f3e2b3","#b98d3e"],["#a9b7ad","#3e4b43"],["#e5d8c9","#7b5e48"],["#f4c6a5","#4d5f80"]];
		const pics = [];
		for (const [i, [a, b]] of pal.entries()) pics.push(await photo(a, b, i));
		const board = await put(V.make("board", today, { title: "2026", color: "#f0ece6" }));
		for (const [i, f] of pics.entries())
			await put(V.make("tile", today, { board: board.id, format: "Image", file: f, title: `Picture ${i + 1}`, x: (i % 5) * 19, y: i > 4 ? 48 : 4, w: 18, h: 42, layer: i + 1 }));
		await put(V.make("tile", today, { board: board.id, format: "Quote", title: "Slow mornings, big plans", x: 77, y: 55, w: 20, h: 30, layer: 12, color: "#dfe7d2" }));
		const cat = `category/${crypto.randomUUID()}`;
		await db.save(cat, "Business");
		const areas = [];
		for (const [i, [t, s, m]] of [["Home", 8, 6], ["Work", 6, 9], ["Health", 6, 6], ["Money", 4, 9], ["People", 9, 6], ["Travel", 6, 3]].entries()) {
			const a = await put(V.make("area", today, { title: t, rank: i }));
			areas.push(a);
			await put(V.make("rating", today, { title: t, area: a.id, date: at(-32), score: s - 2, importance: m }));
			await put(V.make("rating", today, { title: t, area: a.id, date: today, score: s, importance: m }));
		}
		const ms = (title, due, d) => ({ id: crypto.randomUUID(), title, notes: "", due, history: d === undefined ? [] : [`${at(d)}T10:00:00.000Z`] });
		const g1 = await put(V.make("goal", at(-90), { title: "Launch my online shop", area: areas[1].id, end: at(60), notes: "Make it once, sell it while I sleep.", milestones: [ms("Pick a niche", at(-80), -82), ms("Outline the pages", at(-50), -49), ms("Make the mockups", at(-10), -9), ms("Open the shop", at(14)), ms("First ten sales", at(50))] }));
		await put(V.make("goal", at(-60), { title: "Emergency fund", area: areas[3].id, end: at(150), notes: "Three months of rent saved.", manual: 55 }));
		await put(V.make("goal", at(-40), { title: "Run my first 10K", area: areas[2].id, end: at(100), milestones: [ms("Run 3K", at(-20), -18), ms("Run 5K", at(20)), ms("Run 8K", at(60))] }));
		const pr = await item("project", { title: "Home office corner", end: at(30), notes: "A calm place to work.", goal: g1.id });
		const T = (title, p = {}) => item("task", { title, ...p });
		await T("Write the waitlist page", { priority: "High", due: today, status: "Completed", completedOn: today });
		await T("Post on Instagram", { priority: "High", due: today });
		await T("Open the shop", { due: today, category: cat, goal: g1.id });
		await T("Pick a date for January", { start: today });
		await T("Order a desk lamp", { project: pr.id, status: "Completed", completedOn: at(-2), start: at(-2) });
		await T("Measure the wall", { project: pr.id, due: at(3) });
		await T("Call the landlord", { due: at(-2) });
		for (const t of ["Buy a birthday card for Ana", "Renew car insurance", "Idea: a printable habit tracker", "Fix the dripping tap", "Cancel the app I never open"]) await T(t);
		await T("Change the bed sheets", { house: "Chore", start: mon, repeat: "Weekly" });
		await T("Clear out the fridge", { house: "Chore", start: P.add(mon, 5), repeat: "Weekly" });
		await T("Clean the water filter", { house: "Maintenance", start: at(9), repeat: "Monthly" });
		const E = (title, start, time, minutes, p = {}) => item("event", { title, start, time, minutes, ...p });
		await E("Morning routine", at(-20), "06:30", 30, { repeat: "Daily" });
		await E("Day job", P.add(mon, -14), "09:00", 480, { repeat: "Weekdays", days: [1, 2, 3, 4, 5] });
		await E("Work on the shop", P.add(mon, -14), "07:00", 75, { repeat: "Weekdays", days: [1, 2, 3, 4, 5, 6] });
		await E("Brunch with Ana", today, "11:00", 90);
		await E("Content hour", today, "17:30", 60);
		await E("Long walk", at(1), "08:00", 60);
		await E("Mia’s birthday", at(1), "", 60);
		const hs = [];
		for (const [title, odds, p] of [["Drink 2L of water", 0.95, { notes: "Clear skin and steady energy" }], ["10k steps", 0.8, { notes: "Move every day, even desk days" }], ["Pilates or gym", 0.5, { days: [1, 3, 5, 6] }], ["Read before bed", 0.7, { metric: "Duration", target: 20, measure: "minutes" }], ["No-spend day", 0.3, {}]]) {
			const h = await item("habit", { title, start: at(-200), ...p });
			hs.push(h);
			let s = title.length;
			for (let i = -200; i <= 0; i++) {
				s = (s * 9301 + 49297) % 233280;
				if (s / 233280 < odds) await db.rows.put({ id: P.child("log", h, at(i)), value: String(h.target === 20 ? 20 : 1), version: 0 });
			}
		}
		await item("routine", { title: "Evening", members: [hs[0].id, hs[3].id] });
		await item("routine", { title: "Morning", members: [hs[1].id, hs[2].id] });
		for (const [t, a, b] of [["30-day glow up", -12, 17], ["No-spend week", -2, 4]]) {
			const x = await put(V.make("challenge", today, { title: t, start: at(a), end: at(b) }));
			for (let i = a; i < 0; i++) if (i % 4) await db.save(V.checkKey(x, at(i)), "1");
		}
		for (const [i, [t, ar, st]] of [["See the northern lights", 5, "Planned"], ["Solo trip to Lisbon", 5, "Planned"], ["Run a half marathon", 2, "Planned"], ["Pottery class", 0, "Completed"], ["Learn to surf", 5, "Planned"]].entries())
			await put(V.make("bucket", today, { title: t, area: areas[ar].id, cover: i < 4 ? pics[i + 4] : "", status: st, completed: st === "Completed" ? at(-15) : "", end: st === "Planned" ? at(-150 + i * 40) : "" }));
		await put(V.make("plan", today, { title: today.slice(0, 4), dates: [{ id: crypto.randomUUID(), title: "Moving day", date: `${today.slice(0, 4)}-03-14`, type: "Important date" }] }));
		const M = (k, p, d = today) => put(L.make(k, d, p));
		const menu = [["Breakfast", "Overnight oats with berries"], ["Breakfast", "Green smoothie"], ["Lunch", "Chicken Caesar wrap"], ["Lunch", "Red lentil soup"], ["Dinner", "Salmon rice bowl"], ["Dinner", "Chickpea curry"], ["Dinner", "Creamy pesto pasta"]];
		for (let i = 0; i < 7; i++) {
			await M("meal", { slot: "Breakfast", title: menu[i % 2][1] }, P.add(mon, i));
			if (i < 5) await M("meal", { slot: "Lunch", title: menu[2 + (i % 2)][1] }, P.add(mon, i));
			await M("meal", { slot: "Dinner", title: menu[4 + (i % 3)][1] }, P.add(mon, i));
		}
		const first = P.month(today);
		for (let m = 0; m < 6; m++) {
			const s = P.month(today, -m);
			await M("transaction", { title: "Salary", flow: "Income", amount: "62000" }, s);
			for (const [c, a, d] of [["Groceries", 6200 + m * 300, 2], ["Transport", 1800, 5], ["Shopping", 4200 - m * 500, 9], ["Eating out", 2600, 12]]) await M("transaction", { title: c === "Shopping" ? "New shoes" : c, flow: "Expense", amount: String(a), category: c }, P.add(s, d));
		}
		for (const [c, a] of [["Groceries", 9000], ["Transport", 3000], ["Shopping", 4000], ["Eating out", 5000]]) await M("budget", { title: c, category: c, amount: String(a) }, first);
		const rent = await M("bill", { title: "Rent", amount: "18000", cycle: "Monthly", category: "Home" }, P.month(today, -3));
		await put(payment(rent, first, first));
		await M("bill", { title: "Internet", amount: "999", cycle: "Monthly", category: "Home" }, P.add(P.month(today, -3), 27));
		await M("bill", { title: "Phone", amount: "399", cycle: "Monthly", category: "Home" }, P.add(P.month(today, -3), 25));
		await M("subscription", { title: "Spotify", amount: "119", cycle: "Monthly" });
		const books = await M("saving", { title: "Book set", amount: "6000", notes: "The full illustrated set." }, at(80));
		await M("contribution", { title: "Book set", saving: books.id, amount: "2000" });
		const sv = await M("saving", { title: "Emergency fund", amount: "150000" }, at(150));
		await M("contribution", { title: "Emergency fund", saving: sv.id, amount: "82000" });
		const trip = await M("trip", { title: "A week in Lisbon", destination: "Lisbon, Portugal", end: at(45), image: pics[8] }, at(39));
		await M("activity", { title: "Tram 28 and Alfama", trip: trip.id, time: "10:00", location: "Alfama" }, at(39));
		await M("activity", { title: "Day at the beach", trip: trip.id }, at(41));
		for (const [t, s] of [["Passport", "Packed"], ["Walking shoes", "Unpacked"], ["Sunscreen", "Unpacked"]]) await M("pack", { title: t, trip: trip.id, status: s, quantity: "1", category: "Essentials" });
		const mia = await M("person", { title: "Mia", category: "Friend", birthday: `1999${at(1).slice(4)}`, preferences: "Peonies, matcha" });
		await M("person", { title: "Ana", category: "Sister", next: at(4) });
		await M("gift", { title: "Ceramic mug", person: mia.id, cost: "900" });
		for (const [t, d, p, c] of [["Portuguese", "Ordering food and asking for things", 40, "Language"], ["Video editing", "A hook in the first two seconds", 25, "Creative"], ["Copywriting", "Titles that sell", 60, "Work"]]) {
			const k = { ...K.newSkill(today), title: t, description: d, progress: p, category: c, target: "Comfortable" };
			await db.save(k.id, JSON.stringify(k));
			for (let i = 0; i < 90; i += (t.length % 4) + 1 + (i % 3)) { const id = `skillLog/${crypto.randomUUID()}`, date = at(-i - 1), stamp = `${date}T09:00:00.000Z`; await db.save(id, JSON.stringify({ id, source: k.id, date, at: stamp, record: { ...k, date, updated: stamp } })); }
		}
		const pg = { ...K.newPage(today), title: "Shop ideas", category: "Business", tags: "shop, ideas", body: "## Next products\n- A budget planner\n- A planner bundle for students\n\n> Start before you feel ready.\n\n- [ ] Ask Mia to test it" };
		await db.save(pg.id, JSON.stringify(pg));
		const ch = { ...K.newPage(today, pg.id), title: "Launch checklist", body: "Write, test, post." };
		await db.save(ch.id, JSON.stringify(ch));
		await db.save("dashboard", "Schedule,Priorities,Tasks,Habits,Actions,Goals,Projects,Meals,Bills");
		localStorage.setItem("play.name", "Sam");
	});
}
