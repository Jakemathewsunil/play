import { bucket } from "./files";
import { useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useLiveQuery } from "dexie-react-hooks";
import Dexie from "dexie";
import { type Google, Shelf, refresh as fetchGoogle, shelfName } from "./google";
import { Local } from "./local";
import { Settings } from "./settings";
function conflictText(
	id: string,
	here: string | null | undefined,
	there: string | null,
) {
	if (
		!here ||
		!there ||
		!/^(task|habit|event|project|routine|change)\//.test(id)
	)
		return [here ?? "Deleted", there ?? "Deleted"];
	const a = JSON.parse(here),
		b = JSON.parse(there);
	const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
		(k) =>
			k === "title" ||
			(k !== "updated" && JSON.stringify(a[k]) !== JSON.stringify(b[k])),
	);
	return [a, b].map((row) =>
		fields
			.map(
				(k) =>
					k +
					" = " +
					(typeof row[k] === "string"
						? row[k]
						: (JSON.stringify(row[k]) ?? "unchanged")),
			)
			.join(" · "),
	);
}
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
function consumeSignInError() {
	const current = new URL(window.location.href);
	const fragment = new URLSearchParams(current.hash.slice(1));
	const source = current.searchParams.has("error")
		? current.searchParams
		: fragment;
	if (!source.has("error")) return null;
	const denied =
		source.get("error") === "access_denied" &&
		source.get("error_description") === "Private workspace";
	for (const name of [
		"error",
		"error_code",
		"error_description",
		"error_uri",
		"sb",
	])
		current.searchParams.delete(name);
	if (fragment.has("error")) current.hash = "";
	window.history.replaceState(window.history.state, "", current);
	return denied
		? "This Google account doesn’t have access. Try the account linked to Play."
		: "Google sign-in didn’t finish. Please try again.";
}
const signInError = consumeSignInError();
const client =
	url && key ? createClient(url, key, { auth: { flowType: "pkce" } }) : null;
const marker = `play.confirmed.${url}`;
export function Account() {
	const [db, open] = useState<Local | null>(null);
	const [message, show] = useState("Checking access…");
	const [busy, setBusy] = useState(true);
	useEffect(() => {
		if (!client) return;
		const service = client;
		const onStorage = (event: StorageEvent) => {
			if (event.key === marker && !event.newValue) location.reload();
		};
		window.addEventListener("storage", onStorage);
		async function start() {
			if (signInError) {
				show(signInError);
				return;
			}
			const prior = localStorage.getItem(marker);
			if (!navigator.onLine && prior) {
				const cached = new Local(prior);
				if (await cached.confirmed()) open(cached);
				else
					show("Local data is missing. Reconnect to restore synced records.");
				return;
			}
			const { data, error } = await service.auth.getSession();
			if (error) throw error;
			if (!data.session) {
				localStorage.removeItem(marker);
				show("Sign in with the Google account linked to this workspace.");
				return;
			}
			const result = await service.rpc("play_owner");

			if (result.error) {
				if (
					(result.status === 0 || result.status >= 500) &&
					prior === `play:${url}:${data.session.user.id}`
				) {
					const cached = new Local(prior);
					if (await cached.confirmed()) {
						open(cached);
						return;
					}
				}
				throw result.error;
			}
			if (!result.data) {
				localStorage.removeItem(marker);
				await service.auth.signOut({ scope: "local" });
				show("This Google account doesn’t have access.");
				return;
			}
			const name = `play:${url}:${data.session.user.id}`;
			const local = new Local(name);
			if (prior !== name || !(await local.confirmed())) {
				await navigator.locks.request(name, () =>
					local.sync(transport(service), bucket(service, data.session.user.id)),
				);
				localStorage.setItem(marker, name);
			}
			// Greeting name for Home. Kept on this device, editable in Settings.
			const given = data.session.user.user_metadata ?? {};
			const first = String(given.given_name || given.full_name || given.name || "")
				.trim()
				.split(" ")[0];
			if (first && localStorage.getItem("play.name") === null)
				localStorage.setItem("play.name", first);
			open(local);
			navigator.storage?.persist?.().catch(() => false);
		}
		start()
			.catch(() =>
				show("Couldn’t open Play. Check your connection and sign in again."),
			)
			.finally(() => setBusy(false));
		return () => window.removeEventListener("storage", onStorage);
	}, []);
	if (db && client) return <Workspace db={db} service={client} />;
	return (
		<main className="gate">
			<h1>Play</h1>
			{client ? (
				<>
					<p role="status">{message}</p>
					<button
						className="primary"
						type="button"
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							try {
								const { error } = await client.auth.signInWithOAuth({
									provider: "google",
									options: { redirectTo: `${location.origin}/` },
								});
								if (error) throw error;
							} catch {
								show("Sign-in failed. Check your connection and try again.");
								setBusy(false);
							}
						}}
					>
						Continue with Google
					</button>
				</>
			) : (
				<p>
					Google sign-in needs setup. Configure the Supabase project using the
					Play setup guide.
				</p>
			)}
		</main>
	);
}
function transport(service: SupabaseClient) {
	return async (cursor: number, mutation: unknown) => {
		const { data, error } = await service.rpc("play_sync", {
			cursor_version: cursor,
			mutation,
		});
		if (error) throw error;
		return data;
	};
}
function Workspace({ db, service }: { db: Local; service: SupabaseClient }) {
	const objects = bucket(service, db.name.split(":").at(-1) ?? "");
	const count = useLiveQuery(() => db.pending(), [db]);
	const clashes = useLiveQuery(
		async () =>
			Promise.all(
				(await db.clashes.toArray()).map(async (remote) => ({
					remote,
					mine: (await db.rows.get(remote.id))?.value,
				})),
			),
		[db],
	);
	const [expired, expire] = useState(false);
	useEffect(() => {
		const { data } = service.auth.onAuthStateChange((event) => {
			if (event === "SIGNED_OUT" && localStorage.getItem(marker)) expire(true);
			if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") expire(false);
		});
		return () => data.subscription.unsubscribe();
	}, [service]);
	const [status, report] = useState("Checking sync…");
	const [retry, refresh] = useState(0);
	useEffect(() => {
		let timer: number,
			stopped = false,
			delay = 1000;
		const run = async () => {
			clearTimeout(timer);
			if (stopped) return;
			if (!navigator.onLine) {
				report("Offline");
				return;
			}
			try {
				report("Syncing…");
				await navigator.locks.request(db.name, async () => {
					if (!stopped)
						await db.sync(
							transport(service),
							bucket(service, db.name.split(":").at(-1) ?? ""),
						);
				});
				delay = 30000;
				report("Synced");
			} catch {
				delay = Math.min(delay * 2, 60000);
				report("Sync failed");
				const session = await service.auth.getSession().catch(() => null);
				if (session && !session.data.session) expire(true);
			}
			if (!stopped) timer = window.setTimeout(run, delay);
		};
		const trigger = () => {
			clearTimeout(timer);
			timer = window.setTimeout(run, 150);
		};
		const events = ["focus", "online", "offline"];
		for (const event of events) window.addEventListener(event, trigger);
		if (retry >= 0 && count !== undefined) trigger();
		return () => {
			stopped = true;
			clearTimeout(timer);
			for (const event of events) window.removeEventListener(event, trigger);
		};
	}, [service, db, count, retry]);
	const google = useMemo((): Google => {
		const shelf = new Shelf(shelfName(db.name));
		return { shelf, refresh: () => fetchGoogle(shelf, service) };
	}, [db, service]);
	// Google events are fetched apart from syncing, so a problem there can never
	// hold up Play's own records.
	useEffect(() => {
		const check = async () => {
			if (document.hidden || !navigator.onLine) return;
			await navigator.locks.request(
				google.shelf.name,
				{ ifAvailable: true },
				async (lock) => {
					const at = (await google.shelf.state.get("state"))?.at ?? 0;
					if (lock && Date.now() - at > 15 * 60000) await google.refresh?.();
				},
			);
		};
		const quiet = () => void check().catch(() => {});
		quiet();
		const timer = setInterval(quiet, 5 * 60000);
		window.addEventListener("focus", quiet);
		window.addEventListener("online", quiet);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", quiet);
			window.removeEventListener("online", quiet);
		};
	}, [google]);
	async function logout() {
		const pending = await db.pending();
		if (
			!confirm(
				pending
					? "Unsynced changes will remain on this device until you sign in again. Sign out?"
					: "Sign out of Play?",
			)
		)
			return;
		const clear =
			!pending && confirm("Also erase the synced copy on this device?");
		try {
			localStorage.removeItem(marker);
			const { error } = await service.auth.signOut({ scope: "local" });
			if (error) throw error;
			if (clear)
				await navigator.locks.request(db.name, async () => {
					if (!(await db.pending())) {
						await db.delete();
						google.shelf.close();
						await Dexie.delete(google.shelf.name);
					}
				});
			location.replace("/");
		} catch {
			report("Sign-out failed");
		}
	}
	return (
		<Settings
			objects={objects}
			logout={logout}
			google={google}
			db={db}
			status={
				clashes?.length
					? "Conflict"
					: count
						? status === "Synced"
							? "Pending"
							: `${status} · ${count} pending`
						: status
			}
			extra={
				<>
					{expired && (
						<p role="alert">
							Your session expired. Pending changes are saved here.{" "}
							<button type="button" onClick={() => location.reload()}>
								Sign in again
							</button>
						</p>
					)}
					<div className="actions">
						<button type="button" onClick={() => refresh(retry + 1)}>
							Sync now
						</button>
					</div>
					{clashes?.map(({ remote, mine }) => (
						<section key={remote.id}>
							<h2>{remote.id.split("/")[0]} changed on another device</h2>
							<p>
								Here · {conflictText(remote.id, mine, remote.value)[0]}
								<br />
								Cloud · {conflictText(remote.id, mine, remote.value)[1]}
							</p>
							<button
								type="button"
								onClick={() =>
									db
										.resolve(remote, true)
										.catch(() => report("Retry resolution"))
								}
							>
								{remote.value === null
									? "Save as a new record"
									: "Keep this device’s change"}
							</button>
							<button
								type="button"
								onClick={() =>
									db
										.resolve(remote, false)
										.catch(() => report("Retry resolution"))
								}
							>
								Use cloud version
							</button>
						</section>
					))}
				</>
			}
		/>
	);
}
