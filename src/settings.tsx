import { Work } from "./work";
import { useNavigation } from "./navigation";
import { Capture, Head } from "./ui";
import { fresh } from "./product";
import { Quick } from "./quick";
import { Storage } from "./storage";
import { Keep } from "./keep";
import { type Google, Shelf, shelfName } from "./google";
import { GoogleCard } from "./google-ui";
import type { Objects } from "./files";
import { useMemo, useRef, useState } from "react";
import { CloudOff, Cloud, Trash2, Plus } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import type { Local } from "./local";
export function Settings({
	db,
	status = "Prototype · Local only",
	extra,
	objects,
	logout,
	google: given,
}: {
	db: Local;
	status?: string;
	extra?: React.ReactNode;
	objects?: Objects;
	logout?: () => Promise<void>;
	google?: Google;
}) {
	const rows = useLiveQuery(() => db.rows.toArray(), [db]);
	const google = useMemo(
		() => given ?? { shelf: new Shelf(shelfName(db.name)) },
		[given, db],
	);
	const feeds = useLiveQuery(() => google.shelf.feeds.toArray(), [google]);
	const {
		menu,
		editor,
		footer,
		settingsTabs,
		inSettings,
		tab,
		collapsed,
		toggle,
	} = useNavigation(rows, save);
	const [person, rename] = useState(
		() => localStorage.getItem("play.name") ?? "",
	);
	const pending = useLiveQuery(() => db.pending(), [db]);
	const last = useLiveQuery(() => db.meta.get("confirmed"), [db]);
	const [error, fail] = useState("");
	const [editing, edit] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const [draft, type] = useState("");
	const [busy, lock] = useState(false);
	const read = (id: string, fallback: string) =>
		rows?.find((r) => r.id === id)?.value ?? fallback;
	const zone = read("zone", "Asia/Kolkata");
	const start = Number(read("week", "1"));
	const date = new Date(
		new Date().toLocaleDateString("en-US", { timeZone: zone }),
	);
	const categories = rows?.filter(
		(r) => r.id.startsWith("category/") && r.value,
	);
	async function save(id: string, value: string | null) {
		lock(true);
		try {
			await db.save(id, value);
			fail("");
			if (value && id.startsWith("category/")) {
				type("");
				edit("");
			}
		} catch {
			fail("Could not save. Check device storage and try again.");
		} finally {
			lock(false);
		}
	}
	return (
		<div className={collapsed ? "layout compact" : "layout"}>
			<aside>
				<div className="brand">
					<strong>
						<img src="/logo.png" alt="" />
						<span>Play</span>
					</strong>
					{toggle}
				</div>
				<div className="menu">
					{menu}
					<div className="menuFoot">
						<p role="status" className="sync" title={status}>
							{status === "Synced" ? <Cloud /> : <CloudOff />}
							<span>{status}</span>
						</p>
						{footer}
					</div>
				</div>
			</aside>
			<main className={inSettings ? "narrowPage" : "workspace"}>
				{!inSettings && tab !== "Home" && (
					<div className="captures">
						<Capture
							save={async (title) => {
								const x = {
									...fresh(
										"task",
										new Date().toLocaleDateString("sv-SE", { timeZone: zone }),
									),
									title,
								};
								await db.save(x.id, JSON.stringify(x));
							}}
						/>
						<Quick
							zone={zone}
							half={read("clock", "24") === "12"}
							save={(x) => db.save(x.id, JSON.stringify(x))}
						/>
					</div>
				)}
				{inSettings && (
					<>
						<Head title="Settings" sub="Make Play work the way you do." />
						{settingsTabs}
						<h2 className="cap out">{tab}</h2>
					</>
				)}
				{error && <p role="alert">{error}</p>}
				{!rows ? (
					"Loading preferences…"
				) : !inSettings ? (
					<Work
						key={tab}
						tab={tab}
						rows={rows}
						db={db}
						zone={zone}
						start={start}
						objects={objects}
						feeds={feeds}
					/>
				) : tab === "Storage" ? (
					<>
						<Keep db={db} objects={objects} rows={rows} />
						<Storage db={db} objects={objects} rows={rows} />
					</>
				) : tab === "Navigation" ? (
					editor
				) : tab === "Personalization" ? (
					<section className="card">
						<label>
							Your name
							<input
								maxLength={40}
								placeholder="For the greeting on Home"
								value={person}
								onChange={(e) => {
									rename(e.target.value);
									localStorage.setItem("play.name", e.target.value.trim());
								}}
							/>
						</label>
						<small>Your name stays on this device.</small>
						<label>
							Currency
							<select
								value={read("currency", "INR")}
								onChange={(e) => save("currency", e.target.value)}
							>
								{Intl.supportedValuesOf("currency").map((c) => (
									<option key={c}>{c}</option>
								))}
							</select>
						</label>
						<label>
							Time format
							<select
								value={read("clock", "24")}
								onChange={(e) => save("clock", e.target.value)}
							>
								<option value="24">24 hours</option>
								<option value="12">12 hours</option>
							</select>
						</label>
						<p>
							Local time in {zone} ·{" "}
							{new Date().toLocaleTimeString("en-GB", {
								hour: "numeric",
								minute: "2-digit",
								hour12: read("clock", "24") === "12",
								timeZone: zone,
							})}
						</p>
					</section>
				) : tab === "Synchronization" ? (
					<section className="card">
						<p>{pending ?? "Checking"} pending changes</p>
						<p>
							{last
								? `Last successful sync ${new Date(last.value).toLocaleString()}`
								: "No cloud sync confirmed on this device."}
						</p>
						{extra ?? <p>This local prototype keeps changes on this device.</p>}
					</section>
				) : tab === "Account" ? (
					<section className="card">
						<h2>{logout ? "Private Google account" : "Local prototype"}</h2>
						<p>
							Device data is stored without additional encryption. Use a trusted
							browser profile.
						</p>
						{logout && (
							<button type="button" className="primary" onClick={logout}>
								Sign out
							</button>
						)}
					</section>
				) : tab === "Calendar" ? (
					<>
					<section className="card">
						<section aria-label="Week preview">
							<h2>
								{date.toLocaleDateString("en-GB", {
									month: "long",
									year: "numeric",
								})}
							</h2>
							<div className="week">
								{Array.from({ length: 7 }, (_, i) => {
									const offset = i - ((date.getDay() - start + 7) % 7);
									const day = new Date(date);
									day.setDate(day.getDate() + offset);
									return (
										<div key={day.toISOString()}>
											{day.toLocaleDateString("en", { weekday: "short" })}
											<b aria-current={offset === 0 ? "date" : undefined}>
												{day.getDate()}
											</b>
										</div>
									);
								})}
							</div>
						</section>
						<label>
							Week starts on
							<select
								disabled={busy}
								value={start}
								onChange={(e) => save("week", e.target.value)}
							>
								<option value="1">Monday</option>
								<option value="0">Sunday</option>
							</select>
						</label>
						<label>
							Time zone
							<select
								disabled={busy}
								value={zone}
								onChange={(e) => save("zone", e.target.value)}
							>
								{Array.from(
									new Set([
										"Asia/Kolkata",
										"UTC",
										...Intl.supportedValuesOf("timeZone"),
									]),
								).map((z) => (
									<option key={z}>{z}</option>
								))}
							</select>
						</label>
					</section>
					<GoogleCard google={google} />
					</>
				) : (
					<section className="card">
						<form
							className="inline"
							onSubmit={(e) => {
								e.preventDefault();
								if (!busy && draft.trim())
									save(
										editing || `category/${crypto.randomUUID()}`,
										draft.trim(),
									);
							}}
						>
							<input
								ref={input}
								aria-label="Category name"
								placeholder="Category name"
								required
								maxLength={60}
								value={draft}
								onChange={(e) => type(e.target.value)}
							/>
							<button disabled={!draft.trim() || busy} type="submit">
								{editing ? (
									"Save"
								) : (
									<>
										<Plus />
										Add
									</>
								)}
							</button>
						</form>
						{editing && (
							<button
								type="button"
								onClick={() => {
									edit("");
									type("");
								}}
							>
								Cancel edit
							</button>
						)}
						{!categories?.length && <p>No categories yet.</p>}
						{categories?.map((r) => (
							<div className="row" key={r.id}>
								<button
									className="plain rename"
									aria-label={`Rename ${r.value}`}
									type="button"
									onClick={() => {
										edit(r.id);
										type(r.value ?? "");
										input.current?.focus();
									}}
								>
									{r.value}
								</button>
								<button
									type="button"
									disabled={busy || editing === r.id}
									aria-label={`Delete ${r.value}`}
									onClick={() => save(r.id, null)}
								>
									<Trash2 />
								</button>
							</div>
						))}
					</section>
				)}
			</main>
		</div>
	);
}
