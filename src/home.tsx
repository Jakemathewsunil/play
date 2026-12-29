import { Quick } from "./quick";
import {
	ArrowDown,
	ArrowUp,
	GripVertical,
	Plus,
	SlidersHorizontal,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Checkin, HabitGrid } from "./habits";
import { address, skills } from "./knowledge/model";
import { create, rows } from "./life/model";
import { saved } from "./life/saveup";
import { LifestyleWidget } from "./life/widgets";
import {
	add,
	clock,
	dates,
	done,
	expand,
	fresh,
	type Item,
	key,
	mins,
	nextOnly,
	onDate,
	overdue,
	pretty,
	priorities,
	progress,
	topPriorities,
	week,
	widgets,
} from "./product";
import { active } from "./stats";
import {
	cash,
	Capture,
	Card,
	Emoji,
	Head,
	Track,
	dayName,
	emoji,
	long,
	tint,
	useNarrow,
} from "./ui";
import { HomePicture } from "./vision/picture";
import { challengeStats, checkKey, make, score } from "./vision/model";
import { type Context, List, Task } from "./work";

const names: Record<string, string> = {
	Actions: "Quick actions",
	Week: "This week",
	Priorities: "Top priorities",
	Upcoming: "Coming up",
	Meals: "Meals today",
	Goals: "Goals",
};
const wide = [
	"Schedule",
	"Money",
	"Goals",
	"Projects",
	"Challenges",
	"Week",
	"Learning",
	"Trips",
	"Meals",
	"Bills",
];
/** Shown first on phones and small tablets. */
const daily = ["Priorities", "Tasks", "Habits"];
function Schedule({ c, blocks }: { c: Context; blocks: Item[] }) {
	const narrow = useNarrow(620);
	const days = Array.from({ length: narrow ? 2 : 4 }, (_, i) =>
		add(c.today, i),
	);
	const px = 0.72;
	const minute = mins(c.now.slice(11));
	return (
		<div className="scheduleBox">
			<div className="agendaHead">
				<span />
				{days.map((d) => {
					const list = blocks.filter(
						(x) =>
							!x.time &&
							x.start &&
							x.start <= d &&
							(x.end || x.start) >= d &&
							!done(x),
					);
					return (
						<div key={d}>
							<h2 className="cap">{dayName(d, "long")}</h2>
							{list.slice(0, 2).map((x) => (
								<button
									type="button"
									className="plain allDay"
									data-google={x.google ? "" : undefined}
									key={key(x)}
									onClick={() => c.open(x)}
								>
									{x.kind === "task" && <i className="ring" />}
									<span>{x.title}</span>
								</button>
							))}
							{list.length > 2 && <small>+{list.length - 2} more</small>}
						</div>
					);
				})}
			</div>
			<section
				className="agendaScroll"
				aria-label="Schedule"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region
				tabIndex={0}
				ref={(el) => {
					if (el && !el.dataset.ready) {
						el.scrollTop = Math.max(0, (minute - 90) * px);
						el.dataset.ready = "yes";
					}
				}}
			>
				<div className="agenda" style={{ height: 1440 * px }}>
					<div className="agendaHours">
						{Array.from({ length: 23 }, (_, i) => (
							<small key={clock(i * 60)} style={{ top: (i + 1) * 60 * px }}>
								{c.time(clock((i + 1) * 60))}
							</small>
						))}
					</div>
					{days.map((d) => (
						<div className="agendaDay" key={d}>
							{blocks
								.filter((x) => x.start === d && x.time)
								.map((x) => (
									<button
										type="button"
										key={key(x)}
										className={`plain slot${done(x) ? " checked" : ""}`}
										data-google={x.google ? "" : undefined}
										style={{
											top: mins(x.time) * px,
											height: Math.max(20, x.minutes * px - 2),
											background: tint(x),
										}}
										onClick={() => c.open(x)}
									>
										<b>{x.title}</b>
										<small>
											{c.time(x.time)} -{" "}
											{c.time(clock(mins(x.time) + x.minutes))}
										</small>
									</button>
								))}
							{d === c.today && (
								<i className="nowLine" style={{ top: minute * px }} />
							)}
						</div>
					))}
				</div>
			</section>
			{!blocks.some((x) => x.start) && (
				<p>Nothing on the calendar for the next few days.</p>
			)}
		</div>
	);
}
export function Home({ c }: { c: Context }) {
	const small = useNarrow(1050);
	const [edit, set] = useState(false);
	const defaults = [
		"Schedule",
		"Priorities",
		"Tasks",
		"Habits",
		"Actions",
		"Goals",
		"Meals",
	];
	const layout =
		c.values
			.get("dashboard")
			?.split(",")
			.filter((s) => widgets.includes(s)) ?? defaults;
	const save = (list: string[]) =>
		c.run(() => c.db.save("dashboard", list.join(",")));
	function move(i: number, j: number) {
		if (i < 0 || j < 0 || j >= layout.length) return;
		const next = [...layout];
		next.splice(j, 0, ...next.splice(i, 1));
		save(next);
	}
	const d = c.today,
		end = add(d, 30),
		start = week(d, c.start);
	const events = [
		...expand(
			c.items.filter((x) => x.kind === "event"),
			d,
			end,
			c.values,
		),
		...c.google(d, end),
	];
	const pending = c.tasks.filter((x) => !done(x));
	const due = nextOnly(
		pending.filter(
			(x) =>
				onDate(x, d) || overdue(x, c.now) || (x.remind && x.remind <= c.now),
		),
		d,
	);
	const ranked = (x: Item) => priorities.indexOf(x.priority);
	const top = topPriorities(c.tasks, start, c.now);
	const cleared = c.tasks.some(
		(x) => ranked(x) > 0 && done(x) && x.completedOn === d,
	);
	const live = c.habits.filter((x) => !x.archived),
		habits = live.filter((x) => active(x, d));
	const thisWeek = c.tasks.filter(
		(x) => (x.due || x.start) >= start && (x.due || x.start) <= add(start, 6),
	);
	const upcoming = [...events, ...pending, ...c.projects]
		.map((x) => ({
			x,
			date: x.kind === "task" ? x.due : x.kind === "project" ? x.end : x.start,
		}))
		.filter((y) => y.date > d && y.date <= end)
		.sort((a, b) => a.date.localeCompare(b.date));
	const more = (list: ReactNode[], none: string) =>
		list.length ? list : <p>{none}</p>;
	const progressRow = (
		id: string,
		title: string,
		value: number,
		note: string,
		open: () => void,
	) => (
		<button type="button" className="plain goalLine" key={id} onClick={open}>
			<Emoji>{emoji(title)}</Emoji>
			<span>
				<span>
					<b>{title}</b>
					<span>{value}%</span>
				</span>
				<Track label={title} value={value} />
				{note && <small>{note}</small>}
			</span>
		</button>
	);
	function content(s: string) {
		switch (s) {
			case "Learning":
				return more(
					skills(c.values)
						.filter((x) => x.status === "Active")
						.map((x) =>
							progressRow(x.id, x.title, x.progress, x.target, () => {
								location.hash = address(x.id);
							}),
						),
					"No active skills.",
				);
			case "Money":
			case "Meals":
			case "Bills":
			case "Trips":
			case "Birthdays":
				return <LifestyleWidget c={c} name={s} />;
			case "Schedule":
				return <Schedule c={c} blocks={[...events, ...c.tasks]} />;
			case "Tasks":
				return due.length ? (
					<List c={c} list={due} />
				) : (
					<p>Nothing due today or overdue.</p>
				);
			case "Priorities":
				return top.length ? (
					<div className="softList">
						{top.map((x) => (
							<Task key={key(x)} c={c} x={x} />
						))}
					</div>
				) : (
					<p>No open tasks with a priority this week.</p>
				);
			case "Habits":
				return live.length ? (
					<>
						<HabitGrid
							locked
							c={c}
							list={live}
							range={dates(start, add(start, 6))}
							heads={(s) => dayName(s, "narrow")}
							sum={(_, n) => `${n} of 7`}
						/>
						{habits
							.filter((x) => x.metric !== "Binary")
							.map((x) => (
								<Checkin key={x.id} c={c} date={d} x={x} />
							))}
					</>
				) : (
					<p>No habits yet.</p>
				);
			case "Week":
				return (
					<>
						<p className="figure">
							{thisWeek.filter(done).length} of {thisWeek.length}
							<small>tasks complete · {progress(thisWeek)}%</small>
						</p>
						<Track label="Tasks this week" value={progress(thisWeek)} />
					</>
				);
			case "Upcoming":
				return more(
					upcoming.slice(0, 8).map(({ x, date }) => (
						<button
							type="button"
							key={key(x)}
							className="plain line"
							onClick={() => c.open(x)}
						>
							{x.title}
							<span>{pretty(date)}</span>
						</button>
					)),
					"No events or deadlines in the next 30 days.",
				);
			case "Projects":
				return more(
					c.projects
						.filter((x) => x.status === "Active")
						.map((x) => {
							const list = c.tasks.filter((t) => t.project === x.id),
								next = list.find((t) => !done(t));
							return progressRow(
								x.id,
								x.title,
								progress(list),
								next ? `Next: ${next.title}` : "",
								() => c.open(x),
							);
						}),
					"No active projects.",
				);
			case "Goals":
				return more(
					[...c.docs.flatMap((x) => {
						if (x.kind !== "goal" || x.status !== "Active") return [];
						const next = x.milestones.find((m) => m.history.length % 2 === 0);
						return [
							progressRow(
								x.id,
								x.title,
								score(x),
								next ? `Next: ${next.title}` : "",
								() => c.edit(x),
							),
						];
					}),
					...rows(c, "saving").flatMap((x) => {
						const { now, target, full, percent } = saved(c, x);
						if (full) return [];
						return [
							progressRow(
								x.id,
								x.title,
								percent,
								`${cash(now, x.currency)} of ${cash(target, x.currency)} saved`,
								() => {
									location.hash = "Goals";
								},
							),
						];
					})],
					"No active goals.",
				);
			case "Challenges":
				return more(
					c.docs.flatMap((x) => {
						if (x.kind !== "challenge" || x.status !== "Active") return [];
						const id = checkKey(x, d);
						return [
							<div className="entry" key={x.id}>
								<button
									type="button"
									className="plain subject"
									onClick={() => c.edit(x)}
								>
									{x.title}
									<small>{challengeStats(x, d, c.values).progress}%</small>
								</button>
								{d >= x.start && d <= x.end && (
									<button
										type="button"
										aria-label={`${x.title} today`}
										aria-pressed={c.values.get(id) === "1"}
										onClick={() =>
											c.run(() =>
												c.db.save(id, c.values.get(id) === "1" ? "0" : "1"),
											)
										}
									>
										Today
									</button>
								)}
							</div>,
						];
					}),
					"No active challenges.",
				);
		}
	}
	const hour = +c.now.slice(11, 13);
	const name = localStorage.getItem("play.name");
	const greeting = `Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}${name ? `, ${name}` : ""}`;
	const quick: [string, () => void][] = [
		["Task", () => c.create("task")],
		["Event", () => c.create("event")],
		["Spending", () => create(c, "transaction")],
		["Goal", () => c.edit(make("goal", d))],
	];
	const shown = layout.filter((s) => s !== "Actions");
	const card = (s: string) => (
		<Card
			key={s}
			title={s === "Schedule" ? undefined : names[s] || s}
			className={s === "Schedule" ? "full" : ""}
			right={
				s === "Tasks" ? (
					<small>{due.length} to do</small>
				) : s === "Habits" ? (
					<small>{habits.length} today</small>
				) : undefined
			}
		>
			{content(s)}
			{s === "Tasks" && (
				<button
					type="button"
					className="plain addLine"
					onClick={() => c.create("task", { due: d })}
				>
					<Plus />
					Add a task
				</button>
			)}
		</Card>
	);
	return (
		<>
			<HomePicture c={c} />
			<Head
				eyebrow={`${dayName(d, "long")} · ${long(d)}`}
				title={greeting}
				sub={
					top.length
						? `${top.length} of your top priorities to go.`
						: cleared
							? "Your top priorities are done."
							: due.length
								? `${due.length} to do today.`
								: "A clear day. Make it a good one."
				}
				right={
					<div className="bar quick">
						{layout.includes("Actions") &&
							quick.map(([label, run]) => (
								<button
									type="button"
									className="pill"
									key={label}
									onClick={run}
								>
									<Plus />
									{label}
								</button>
							))}
						<button
							type="button"
							className="pill"
							aria-pressed={edit}
							onClick={() => set(!edit)}
						>
							<SlidersHorizontal />
							{edit ? "Done" : "Customize"}
						</button>
					</div>
				}
			/>
			{edit ? (
				<Card title="Choose what Home shows">
					<div className="bar">
						{widgets.map((s) => (
							<button
								type="button"
								className="pill"
								key={s}
								aria-pressed={layout.includes(s)}
								onClick={() =>
									save(
										layout.includes(s)
											? layout.filter((k) => k !== s)
											: [...layout, s],
									)
								}
							>
								{s}
							</button>
						))}
					</div>
					{layout.map((s, i) => (
						<fieldset
							className="soft"
							key={s}
							draggable
							onDragStart={(e) => e.dataTransfer.setData("text/plain", s)}
							onDragOver={(e) => e.preventDefault()}
							onDrop={(e) => {
								e.preventDefault();
								move(layout.indexOf(e.dataTransfer.getData("text/plain")), i);
							}}
						>
							<GripVertical />
							<span>{s}</span>
							<button
								type="button"
								className="plain"
								disabled={!i}
								aria-label={`Move ${s} up`}
								onClick={() => move(i, i - 1)}
							>
								<ArrowUp />
							</button>
							<button
								type="button"
								className="plain"
								disabled={i === layout.length - 1}
								aria-label={`Move ${s} down`}
								onClick={() => move(i, i + 1)}
							>
								<ArrowDown />
							</button>
						</fieldset>
					))}
					<button type="button" onClick={() => save(defaults)}>
						Reset layout
					</button>
				</Card>
			) : (
				<div className="homeGrid">
					{small && (
						<div className="homeSide">
							{shown.filter((s) => daily.includes(s)).map(card)}
						</div>
					)}
					<div className="homeWide">
						{shown.filter((s) => wide.includes(s)).map(card)}
					</div>
					<div className="homeSide">
						{shown
							.filter((s) => !wide.includes(s) && !(small && daily.includes(s)))
							.map(card)}
					</div>
					{!shown.length && <p>Use Customize to show widgets.</p>}
				</div>
			)}
			<div className="homeCapture captures">
				<Capture
					save={async (title) => {
						const x = { ...fresh("task", d), title };
						await c.db.save(x.id, JSON.stringify(x));
					}}
				/>
				<Quick
					zone={c.zone}
					half={c.values.get("clock") === "12"}
					save={(x) => c.db.save(x.id, JSON.stringify(x))}
				/>
			</div>
		</>
	);
}
