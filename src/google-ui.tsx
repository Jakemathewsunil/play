import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { feedName, type Google } from "./google";
import { add, clock, type Item, mins, pretty } from "./product";
/** Google descriptions can hold HTML. Only its words are shown. */
function words(s: string) {
	const html = s.replace(/<br\s*\/?>|<\/(p|li|div)>/gi, "\n");
	return (
		new DOMParser().parseFromString(html, "text/html").body.textContent ?? ""
	).trim();
}
export function GoogleEvent({
	x,
	time,
	close,
}: {
	x: Item;
	time: (s: string) => string;
	close: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	const finish = x.time ? mins(x.time) + x.minutes : 0;
	const last = add(x.start, Math.floor(finish / 1440));
	const when = x.time
		? `${pretty(x.start)}, ${time(x.time)} - ${last === x.start ? "" : `${pretty(last)}, `}${time(clock(finish % 1440))}`
		: x.end && x.end !== x.start
			? `${pretty(x.start)} - ${pretty(x.end)}, all day`
			: `${pretty(x.start)}, all day`;
	const notes = words(x.notes);
	return (
		<dialog ref={ref} aria-label="Google event" onCancel={close} onClose={close}>
			<form method="dialog">
				<div className="bar">
					<h2>{x.title}</h2>
					<button type="submit">Close</button>
				</div>
				<p>{when}</p>
				{x.location && <p>{x.location}</p>}
				{notes && <p className="googleNotes">{notes}</p>}
				<small>
					From {x.google} in Google Calendar. View only here.
				</small>
				<div className="foot">
					<a
						href={`https://calendar.google.com/calendar/r/day/${x.start.split("-").map(Number).join("/")}`}
						target="_blank"
						rel="noreferrer"
					>
						Open Google Calendar
					</a>
				</div>
			</form>
		</dialog>
	);
}
export function GoogleCard({ google }: { google: Google }) {
	const feeds = useLiveQuery(() => google.shelf.feeds.toArray(), [google]);
	const state = useLiveQuery(() => google.shelf.state.get("state"), [google]);
	const [busy, lock] = useState(false),
		[error, fail] = useState("");
	async function run() {
		lock(true);
		fail("");
		try {
			await google.refresh?.();
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<section className="card">
			<h2>Google Calendar</h2>
			{feeds?.length ? (
				<>
					<p>
						Your Google events show on Plan and Home. They’re view only here.
					</p>
					{feeds.map((f) => (
						<div className="row" key={f.id}>
							<span>{f.text ? feedName(f) : "A calendar"}</span>
							<small>
								{f.broken ? "Google didn’t accept its private link" : "Connected"}
							</small>
						</div>
					))}
				</>
			) : (
				<p>
					{state?.problem === "links"
						? "Almost there. The private calendar link hasn’t been added in Supabase yet."
						: "Not connected yet."}
				</p>
			)}
			{google.refresh && (
				<div className="bar">
					<button type="button" disabled={busy} onClick={run}>
						<RefreshCw />
						{busy ? "Checking…" : "Check now"}
					</button>
					{state && !state.problem && (
						<small>Last checked {new Date(state.at).toLocaleString()}</small>
					)}
				</div>
			)}
			{error && <p role="alert">{error}</p>}
		</section>
	);
}
