import { Mic, Plus, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDictation } from "./dictate";
import { add, clock, mins, weekdays, type Item } from "./product";
import { type Plan, record, type Sort, sorts, understand } from "./sentence";
import { Chip, Seg, short } from "./ui";
import type { Doc } from "./vision/model";
const limit = 200;
const names: Record<Sort, string> = {
	task: "Task",
	event: "Event",
	project: "Project",
	goal: "Goal",
};
/** What was understood, in the words shown under the box. */
function facts(p: Plan, today: string, half: boolean) {
	const date = (d: string) =>
		d === today
			? "Today"
			: d === add(today, 1)
				? `Tomorrow, ${short(d)}`
				: `${weekdays[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${short(d)}${
						d.slice(0, 4) === today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`
					}`;
	const time = (t: string) =>
		half
			? `${Number(t.slice(0, 2)) % 12 || 12}${t.slice(2)} ${t < "12" ? "am" : "pm"}`
			: t;
	const units: Record<string, string> = {
		Daily: "days",
		Weekly: "weeks",
		Monthly: "months",
		Yearly: "years",
	};
	const repeat =
		p.repeat === "Custom"
			? `Every ${p.interval} ${units[p.unit]}`
			: p.repeat === "Weekdays"
				? `Every ${p.days.map((d) => weekdays[d]).join(", ")}`
				: p.repeat;
	const list = [
		p.start &&
			(p.sort === "goal" || p.sort === "project"
				? `Starts ${date(p.start)}`
				: date(p.start)),
		p.time &&
			(p.minutes
				? `${time(p.time)} - ${time(clock(mins(p.time) + p.minutes))}`
				: time(p.time)),
		!p.time && p.minutes > 0 && `Takes ${p.minutes} min`,
		p.end && (p.sort === "event" ? `Until ${date(p.end)}` : `By ${date(p.end)}`),
		p.due && `Due ${date(p.due)}`,
		p.repeat !== "Never" && repeat,
		p.until && `Until ${date(p.until)}`,
		p.priority !== "None" && `${p.priority} priority`,
		p.remind &&
			(p.start ? "Reminder" : `Reminder at ${time(p.remind.slice(11))}`),
	].filter((s): s is string => !!s);
	if (p.sort === "task" && !p.start && !p.due) list.push("No date, goes to Inbox");
	return list;
}
export function Quick({
	zone,
	half,
	save,
}: {
	zone: string;
	half: boolean;
	save: (x: Item | Doc<"goal">) => Promise<void>;
}) {
	const [text, type] = useState(""),
		[chosen, choose] = useState<Sort>(),
		[note, say] = useState(""),
		[busy, lock] = useState(false);
	const before = useRef("");
	const input = useRef<HTMLInputElement>(null);
	const voice = useDictation(
		(heard) => type(`${before.current} ${heard}`.trim().slice(0, limit)),
		say,
	);
	useEffect(() => {
		if (!note) return;
		const t = setTimeout(() => say(""), 5000);
		return () => clearTimeout(t);
	}, [note]);
	const now = new Date()
		.toLocaleString("sv-SE", { timeZone: zone })
		.slice(0, 16)
		.replace(" ", "T");
	const today = now.slice(0, 10);
	const plan = text.trim() ? understand(text, now, chosen) : undefined;
	return (
		<form
			className="capture quick"
			onSubmit={async (e) => {
				e.preventDefault();
				if (!plan?.title || busy) return;
				voice.cancel();
				lock(true);
				try {
					await save(record(plan, today));
					type("");
					choose(undefined);
					say(`${names[plan.sort]} saved: ${plan.title}`);
					input.current?.focus();
				} catch {
					say("Could not save. Try again.");
				} finally {
					lock(false);
				}
			}}
		>
			<div className="quickBox">
				<input
					ref={input}
					aria-label="Type it out"
					placeholder={
						voice.listening
							? "Listening…"
							: "Type it out - design for Create tomorrow 6 pm"
					}
					maxLength={limit}
					autoComplete="off"
					value={text}
					onChange={(e) => {
						// Typing takes over from the microphone.
						voice.cancel();
						type(e.target.value);
						if (!e.target.value.trim()) choose(undefined);
					}}
				/>
				{voice.supported && (
					<button
						type="button"
						className="plain mic"
						aria-label="Dictate"
						aria-pressed={voice.listening}
						title="Speak instead of typing. Your browser may send the sound to its maker to turn it into text."
						onClick={() => {
							if (voice.listening) {
								voice.stop();
								return;
							}
							before.current = text.trim();
							say("");
							voice.start();
							input.current?.focus();
						}}
					>
						{voice.listening ? <Square /> : <Mic />}
					</button>
				)}
			</div>
			{plan && (
				<section className="quickPreview" aria-label="What Play understood">
					<Seg
						label="Save as"
						options={sorts.map((s) => [s, names[s]] as [string, string])}
						value={plan.sort}
						change={(s) => {
							choose(s as Sort);
							input.current?.focus();
						}}
					/>
					<p className="name">{plan.title || "Add a few words for the title"}</p>
					<div className="chips">
						{facts(plan, today, half).map((s) => (
							<Chip key={s}>{s}</Chip>
						))}
					</div>
					<div className="bar">
						<button
							type="submit"
							className="primary"
							disabled={!plan.title || busy}
						>
							<Plus />
							Save {plan.sort}
						</button>
						<small>or press Enter</small>
					</div>
				</section>
			)}
			<span role="status">{note}</span>
		</form>
	);
}
