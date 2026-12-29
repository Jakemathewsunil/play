import { GripVertical, StickyNote } from "lucide-react";
import type { Context } from "./work";
import { done, fresh, type Item, key } from "./product";
import { Capture, Card, Emoji, dayName, emoji, short } from "./ui";
/** What a dragged thought is called, so the notes board accepts nothing else. */
export const thought = "application/x-play-thought";
export const inboxOf = (c: Context) =>
	c.tasks
		.filter((t) => !done(t) && !t.start && !t.due)
		.sort((a, b) => b.created.localeCompare(a.created));
/** True when a thought holds only words, so a sticky note can replace it. */
export function plain(t: Item) {
	const blank = fresh("task", "2000-01-01");
	const free = ["id", "title", "notes", "created", "updated"];
	return (Object.keys(t) as (keyof Item)[]).every(
		(k) =>
			free.includes(k) ||
			JSON.stringify(t[k] || "") === JSON.stringify(blank[k] || ""),
	);
}
function letGo(c: Context, t: Item) {
	if (
		!confirm(
			t.occurrence
				? `Skip “${t.title}” this time?`
				: `Let go of “${t.title}”? This deletes the task.`,
		)
	)
		return;
	c.run(() =>
		t.occurrence ? c.update(t, { skip: true }) : c.db.save(t.id, null),
	);
}
export function Triage({
	c,
	t,
	action,
}: {
	c: Context;
	t: Item;
	action: string;
}) {
	return (
		<div className="triage">
			<Emoji>{emoji(t.title, "🌙")}</Emoji>
			<div>
				<p>{t.title}</p>
				<small>
					{t.start || t.due
						? `Planned for ${dayName(t.start || t.due)} ${short(t.start || t.due)}`
						: "On your mind"}
				</small>
				<div className="bar">
					<button type="button" onClick={() => letGo(c, t)}>
						Let go
					</button>
					<button type="button" className="primary" onClick={() => c.open(t)}>
						{action}
					</button>
				</div>
			</div>
		</div>
	);
}
/** "Empty your head" and "Clear your inbox", shown under the sticky notes. */
export function Inbox({
	c,
	stick,
}: {
	c: Context;
	stick: (t: Item) => void;
}) {
	const inbox = inboxOf(c);
	return (
		<div className="grid2 inbox">
			<Card title="Empty your head" className="graph">
				{inbox.length > 0 && (
					<ul className="thoughts">
						{inbox.map((t) => (
							<li
								key={key(t)}
								draggable
								title="Drag onto the board to make it a sticky note"
								onDragStart={(e) => {
									e.dataTransfer.setData(thought, t.id);
									e.dataTransfer.effectAllowed = "move";
								}}
							>
								<span>{t.title}</span>
								<button
									type="button"
									className="plain"
									aria-label={`Make a sticky note from ${t.title}`}
									title="Make it a sticky note"
									onClick={() => stick(t)}
								>
									<StickyNote />
								</button>
								<GripVertical aria-hidden="true" />
							</li>
						))}
					</ul>
				)}
				<Capture
					save={async (title) => {
						const x = { ...fresh("task", c.today), title };
						await c.db.save(x.id, JSON.stringify(x));
					}}
				/>
			</Card>
			<Card
				title="Clear your inbox"
				right={<small>{inbox.length} left</small>}
			>
				{!inbox.length && <p>Your inbox is clear.</p>}
				{inbox.slice(0, 1).map((t) => (
					<Triage key={key(t)} c={c} t={t} action="Make a plan" />
				))}
				{inbox.length > 1 && <h3 className="cap">Up next</h3>}
				{inbox.slice(1, 4).map((t) => (
					<button
						type="button"
						className="plain line"
						key={key(t)}
						onClick={() => c.open(t)}
					>
						{t.title}
					</button>
				))}
				{inbox.length > 4 && <small>and {inbox.length - 4} more</small>}
			</Card>
		</div>
	);
}
