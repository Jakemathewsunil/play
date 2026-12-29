import { calendar, lifestyle } from "./life/calendar";
import type { Life } from "./life/model";
import { all, checkKey, type Doc } from "./vision/model";
import { useState } from "react";
import { Inbox, Plus, Repeat2, SlidersHorizontal } from "lucide-react";
import { Checkin, HabitGrid, RoutineList } from "./habits";
import { dailyMeals } from "./life/model";
import { active } from "./stats";
import {
	Card,
	Head,
	Pick,
	Seg,
	Stepper,
	Tick,
	dayName,
	emoji,
	long,
	monthYear,
	span,
	tint,
} from "./ui";
import {
	type Item,
	add,
	month,
	week,
	pretty,
	dates,
	diff,
	expand,
	key,
	clock,
	mins,
	done,
	states,
	day,
	weekdays,
	weekday,
	priorities,
	nextOnly,
	onDate,
	overdue,
} from "./product";
import { type Context, New, Task } from "./work";
type Block = {
	x: Item | Life | Doc<"goal" | "challenge">;
	label: string;
	start: number;
	duration: number;
	deadline: boolean;
	group: string;
};
export function Planner({ c }: { c: Context }) {
	const [d, pick] = useState(c.today),
		[view, show] = useState(
			matchMedia("(max-width:660px)").matches ? "Day" : "Week",
		),
		[hidden, hide] = useState<string[]>([]),
		[selected, select] = useState(""),
		[layout, arrange] = useState("Days"),
		[panel, open] = useState("");
	const columns = view === "Week" && layout === "Days";
	// One hour in pixels, matching .hour in theme.css.
	const hour = 44;
	const year = `${d.slice(0, 4)}-01-01`,
		wide = view === "Year" || view === "Month";
	const a =
		view === "Year"
			? year
			: view === "Month"
				? month(d)
				: view === "Week"
					? week(d, c.start)
					: d;
	const b =
		view === "Year"
			? add(month(a, 12), -1)
			: view === "Month"
				? add(month(a, 1), -1)
				: view === "Week"
					? add(a, 6)
					: a;
	const range = dates(a, b);
	const events = [
		...expand(
			c.items.filter((x) => x.kind === "task" || x.kind === "event"),
			a,
			b,
			c.values,
		),
		...(hidden.includes("Google") ? [] : c.google(a, b)),
	];
	const inbox = c.tasks.filter((t) => !t.start && !done(t));
	const blocks = new Map<string, Block[]>();
	function put(
		date: string,
		x: Block["x"],
		label: string,
		start = -1,
		duration = 0,
		deadline = false,
		group = "",
	) {
		if (date >= a && date <= b)
			blocks.set(date, [
				...(blocks.get(date) || []),
				{ x, label, start, duration, deadline, group },
			]);
	}
	for (const x of events) {
		if (x.kind === "task" && !hidden.includes("Deadlines"))
			put(x.due, x, `Due · ${x.title}`, -1, 0, true);
		if (!x.start || (!x.google && hidden.includes(x.kind === "task" ? "Tasks" : "Events")))
			continue;
		if (!x.time) {
			const last = x.end || x.start;
			if (last >= a && x.start <= b)
				for (const s of dates([x.start, a].sort()[1], [last, b].sort()[0]))
					put(s, x, x.title);
		} else {
			for (
				let n = 0;
				n <= Math.floor((mins(x.time) + x.minutes - 1) / 1440);
				n++
			) {
				const offset = mins(x.time) - 1440 * n;
				put(
					add(x.start, n),
					x,
					x.title,
					Math.max(0, offset),
					Math.min(1440, offset + x.minutes) - Math.max(0, offset),
				);
			}
		}
	}
	if (!hidden.includes("Projects"))
		for (const p of c.projects) {
			put(p.end, p, `Project · ${p.title}`, -1, 0, true);
			for (const s of p.steps)
				put(s.date, p, `Milestone · ${s.title}`, -1, 0, true);
		}
	if (!hidden.includes("Goals"))
		for (const g of all(c, "goal")) {
			put(g.end, g, `Goal · ${g.title}`, -1, 0, true);
			for (const m of g.milestones)
				put(m.due, g, `Milestone · ${m.title}`, -1, 0, true);
		}
	if (!hidden.includes("Challenges"))
		for (const x of all(c, "challenge"))
			if (x.status !== "Archived")
				for (const d of range)
					if (d >= x.start && d <= x.end)
						put(
							d,
							x,
							(c.values.get(checkKey(x, d)) === "1" ? "✓ " : "Challenge · ") +
								x.title,
							-1,
							0,
							true,
						);
	for (const item of calendar(c, a, b))
		if (!hidden.includes(item.group))
			put(item.date, item.x, item.label, -1, 0, true, item.group);
	function move(n: number) {
		pick(
			wide
				? month(a, n * (view === "Year" ? 12 : 1))
				: add(d, n * range.length),
		);
	}
	function schedule(x: Item, date: string, time: string) {
		const end = x.end && !time ? add(date, diff(x.end, x.start)) : "";
		c.run(() => c.update(x, { start: date, time, end }));
	}
	function drop(e: React.DragEvent, date: string, time: string) {
		e.preventDefault();
		const id = e.dataTransfer.getData("text/plain");
		const x = [...events, ...inbox].find((t) => key(t) === id);
		if (x) schedule(x, date, wide ? x.time : time);
	}
	function block(t: Block, style?: React.CSSProperties) {
		const { x, label, deadline, start } = t;
		if (lifestyle(x))
			return (
				<button
					type="button"
					className="plain block"
					data-group={t.group}
					key={x.id + label}
					onClick={() => c.lifeEdit(x)}
				>
					{t.group === "Meals" ? (
						<>
							<i aria-hidden="true">{emoji(x.title, "🍽️")}</i> {x.title}
						</>
					) : (
						label
					)}
				</button>
			);
		if (x.kind === "goal" || x.kind === "challenge")
			return (
				<button
					type="button"
					className="plain block"
					data-group={x.kind}
					key={x.id + label}
					onClick={() => c.edit(x)}
				>
					{label}
				</button>
			);
		return (
			<button
				type="button"
				className={`plain block${done(x) ? " checked" : ""}`}
				data-google={x.google ? "" : undefined}
				style={{
					...style,
					background: deadline
						? "var(--soft)"
						: x.kind === "task" && !style
							? undefined
							: tint(x),
				}}
				key={key(x) + label + start}
				draggable={!deadline && !x.google}
				onDragStart={(e) => e.dataTransfer.setData("text/plain", key(x))}
				onClick={() => (x.google ? c.open(x) : select(key(x)))}
				title={label}
			>
				{style ? (
					<>
						<b>{label}</b>
						<small>
							{c.time(clock(start))} - {c.time(clock(start + t.duration))}
						</small>
					</>
				) : (
					<>
						{start >= 0 && <small>{c.time(clock(start))} </small>}
						{label}
						{x.occurrence && <Repeat2 aria-label="Repeats" />}
					</>
				)}
				{style && !x.google && x.start >= a && x.time && start === mins(x.time) && (
					<span
						className="grip"
						draggable={false}
						onPointerDown={(e) => {
							e.preventDefault();
							e.stopPropagation();
							const top = e.clientY;
							const resize = (f: PointerEvent) => {
								const minutes = Math.max(
									15,
									x.minutes + 15 * Math.round((f.clientY - top) / (hour / 4)),
								);
								if (minutes <= 525600 && minutes !== x.minutes)
									c.run(() => c.update(x, { minutes }));
							};
							window.addEventListener("pointerup", resize, { once: true });
							window.addEventListener(
								"pointercancel",
								() => window.removeEventListener("pointerup", resize),
								{ once: true },
							);
						}}
					/>
				)}
			</button>
		);
	}
	const focus = [...events, ...inbox, ...c.projects].find(
		(x) => key(x) === selected,
	);
	function go(s: string) {
		pick(s);
		show("Day");
	}
	function cells(first: string, last: string, mini: boolean) {
		return (
			<div className={mini ? "month mini" : "month"}>
				{Array.from({ length: 7 }, (_, i) => weekdays[(i + c.start) % 7]).map(
					(w) => (
						<small key={w}>{mini ? w[0] : w}</small>
					),
				)}
				{dates(first, last).map((s) => {
					const list = blocks.get(s) || [];
					return (
						<fieldset
							key={s}
							style={
								s === first
									? { gridColumnStart: ((weekday(s) - c.start + 7) % 7) + 1 }
									: undefined
							}
							onDragOver={(e) => e.preventDefault()}
							onDrop={(e) => drop(e, s, "")}
						>
							<button
								type="button"
								aria-current={s === c.today ? "date" : undefined}
								className={list.length ? "plain num marked" : "plain num"}
								title={`${pretty(s)} · ${list.length}`}
								onClick={() => go(s)}
							>
								{Number(s.slice(8))}
							</button>
							{!mini && list.slice(0, 4).map((t) => block(t))}
							{!mini && list.length > 4 && (
								<button
									type="button"
									className="plain moreLink"
									onClick={() => go(s)}
								>
									{list.length - 4} more
								</button>
							)}
						</fieldset>
					);
				})}
			</div>
		);
	}
	const allDay = (s: string) =>
		(blocks.get(s) || []).filter((t) => t.start < 0 && t.group !== "Meals");
	const dayHead = (s: string) => (
		<button
			type="button"
			className="plain dayHead"
			aria-label={pretty(s)}
			aria-current={s === c.today ? "date" : undefined}
			onClick={() => go(s)}
		>
			<b>{dayName(s)}</b>{" "}
			<span>{+s.slice(8)}</span>
		</button>
	);
	const label =
		view === "Day"
			? `${dayName(d, "long")} ${long(d)}`
			: view === "Week"
				? span(a, b)
				: view === "Month"
					? monthYear(a)
					: a.slice(0, 4);
	const ranked = (x: Item) => priorities.indexOf(x.priority);
	const inRange = (x: Item) =>
		(x.start && x.start >= a && x.start <= b) ||
		(x.due && x.due >= a && x.due <= b);
	const top = c.tasks
		.filter((x) => ranked(x) > 0 && (inRange(x) || (!done(x) && a <= c.today && b >= c.today)))
		.sort((x, y) => ranked(y) - ranked(x))
		.slice(0, 5);
	const priorityCard = (
		<Card title="Top priorities">
			{!top.length && <p>Give a task a priority and it shows up here.</p>}
			<div className="softList">
				{top.map((x) => (
					<Task key={key(x)} c={c} x={x} />
				))}
			</div>
		</Card>
	);
	const habits = c.habits.filter((x) => !x.archived);
	const dayTasks =
		d === c.today
			? nextOnly(
					c.tasks.filter((x) => onDate(x, d) || overdue(x, c.now)),
					d,
				)
			: c.tasks.filter((x) => onDate(x, d));
	const routines = c.items.filter((x) => x.kind === "routine");
	const meals = dailyMeals(c, d);
	const timeline = () => (
				<div
					className="timeline"
					key={view}
					ref={(el) => {
						if (el && !el.dataset.ready) {
							el.scrollTop = 6.5 * hour;
							el.dataset.ready = "yes";
						}
					}}
				>
					<div
						className="hours"
						style={{
							gridTemplateColumns: `56px repeat(${range.length},minmax(${range.length > 1 ? 112 : 60}px,1fr))`,
						}}
					>
						<div className="capCell">
							<small>All day</small>
						</div>
						{range.map((s) => (
							<fieldset
								className="capCell"
								key={s}
								onDragOver={(e) => e.preventDefault()}
								onDrop={(e) => drop(e, s, "")}
							>
								{range.length > 1 && dayHead(s)}
								{allDay(s)
									.slice(0, range.length > 1 ? 4 : 20)
									.map((t) => block(t))}
								{range.length > 1 && allDay(s).length > 4 && (
									<button
										type="button"
										className="plain moreLink"
										onClick={() => go(s)}
									>
										{allDay(s).length - 4} more
									</button>
								)}
							</fieldset>
						))}
						<div>
							{Array.from({ length: 24 }, (_, i) => (
								<small className="hour" key={clock(i * 60)}>
									{c.time(clock(i * 60))}
								</small>
							))}
						</div>
						{range.map((s) => {
							const list = (blocks.get(s) || []).filter((t) => t.start >= 0);
							const lanes: Block[][] = [];
							for (const t of list.sort((x, y) => x.start - y.start)) {
								const lane = lanes.find((l) =>
									l.every((y) => y.start + y.duration <= t.start),
								);
								if (lane) lane.push(t);
								else lanes.push([t]);
							}
							return (
								<div className="track" key={s}>
									{Array.from({ length: 24 }, (_, i) => (
										<button
											type="button"
											className="plain hour"
											aria-label={`Add event ${s} ${clock(i * 60)}`}
											key={clock(i * 60)}
											onClick={() =>
												c.create("event", { start: s, time: clock(i * 60) })
											}
											onDragOver={(e) => e.preventDefault()}
											onDrop={(e) =>
												drop(
													e,
													s,
													clock(
														i * 60 +
															Math.floor(
																(e.clientY -
																	e.currentTarget.getBoundingClientRect().top) /
																	(hour / 4),
															) *
																15,
													),
												)
											}
										/>
									))}
									{s === c.today && (
										<i
											className="nowLine"
											style={{ top: (mins(c.now.slice(11)) * hour) / 60 }}
										/>
									)}
									{lanes.map((lane, i) =>
										lane.map((t) =>
											block(t, {
												position: "absolute",
												top: (t.start * hour) / 60,
												height: Math.max(18, (t.duration * hour) / 60 - 2),
												left: `${(i * 100) / lanes.length}%`,
												width: `${100 / lanes.length}%`,
											}),
										),
									)}
								</div>
							);
						})}
					</div>
				</div>
	);
	return (
		<>
			<Head
				title="Plan"
				sub={`Everything for the ${view.toLowerCase()} in one place. Drag a task onto a day.`}
				info="Tap an empty hour to add an event there. Drag the lower edge of a block to change how long it takes."
				right={
					<div className="bar">
						<New c={c} kind="event" p={{ start: d }} />
						<New c={c} kind="task" />
					</div>
				}
			/>
			<div className="toolbar">
				<div className="bar">
					<Stepper label={label} prev={() => move(-1)} next={() => move(1)}>
						<Pick label="Planner date" type="date" value={d} change={pick} />
					</Stepper>
					{(c.today < a || c.today > b) && (
						<button
							type="button"
							className="pill"
							onClick={() => pick(c.today)}
						>
							Today
						</button>
					)}
				</div>
				<div className="bar">
					<button
						type="button"
						className="plain tool"
						aria-expanded={panel === "inbox"}
						onClick={() => open(panel === "inbox" ? "" : "inbox")}
					>
						<Inbox />
						Inbox <small>{inbox.length}</small>
					</button>
					<button
						type="button"
						className="plain tool"
						aria-label="Filters"
						aria-expanded={panel === "filters"}
						onClick={() => open(panel === "filters" ? "" : "filters")}
					>
						<SlidersHorizontal />
						{hidden.length > 0 && <i className="badge" />}
					</button>
					{view === "Week" && (
						<Seg
							label="Week layout"
							options={["Days", "Hours"]}
							value={layout}
							change={arrange}
						/>
					)}
					<Seg
						label="View"
						options={["Day", "Week", "Month", "Year"]}
						value={view}
						change={show}
					/>
				</div>
			</div>
			{panel === "filters" && (
				<Card title="Show on the plan">
					<div className="bar">
						{[
							"Tasks",
							"Events",
							...(c.hasGoogle ? ["Google"] : []),
							"Deadlines",
							"Projects",
							"Goals",
							"Challenges",
							"Meals",
							"Trips",
							"People",
							"Bills",
						].map((s) => (
							<button
								type="button"
								className="pill"
								key={s}
								aria-pressed={!hidden.includes(s)}
								onClick={() =>
									hide(
										hidden.includes(s)
											? hidden.filter((k) => k !== s)
											: [...hidden, s],
									)
								}
							>
								{s}
							</button>
						))}
					</div>
				</Card>
			)}
			{panel === "inbox" && (
				<Card title={`Unscheduled · ${inbox.length}`}>
					<p>
						Drag onto a day or hour, or open a task to set its date and time.
					</p>
					<div className="cols2">
						{inbox.map((x) => (
							<Task key={key(x)} x={x} c={c} />
						))}
					</div>
				</Card>
			)}
			{focus && (
				<div className="card bar inspector">
					<button type="button" onClick={() => c.open(focus)}>
						Edit {focus.title}
					</button>
					{c.docs
						.filter((d) => d.id === focus.link || d.id === focus.goal)
						.map((d) => (
							<button key={d.id} type="button" onClick={() => c.edit(d)}>
								Open {d.title}
							</button>
						))}
					{focus.link && c.items.find((y) => y.id === focus.link) && (
						<button
							type="button"
							onClick={() =>
								c.open(c.items.find((y) => y.id === focus.link) as Item)
							}
						>
							Open linked record
						</button>
					)}
					{focus.kind === "task" && (
						<>
							<button
								type="button"
								onClick={() =>
									c.run(() =>
										c.update(focus, {
											status: done(focus) ? states[0] : states[2],
										}),
									)
								}
							>
								{done(focus) ? "Reopen" : "Complete"}
							</button>
							<button
								type="button"
								onClick={() => {
									c.run(() => c.update(focus, { start: "", time: "" }));
									select("");
								}}
							>
								Unschedule
							</button>
						</>
					)}
					{focus.time && (
						<>
							<button
								type="button"
								disabled={focus.minutes <= 15}
								onClick={() =>
									c.run(() => c.update(focus, { minutes: focus.minutes - 15 }))
								}
							>
								−15 min
							</button>
							<button
								type="button"
								onClick={() =>
									c.run(() => c.update(focus, { minutes: focus.minutes + 15 }))
								}
							>
								+15 min
							</button>
							<span>{focus.minutes} min</span>
						</>
					)}
					<button type="button" onClick={() => select("")}>
						Close
					</button>
				</div>
			)}
			{view === "Year" ? (
				<div className="card year">
					{Array.from({ length: 12 }, (_, i) => month(a, i)).map((s) => (
						<div key={s}>
							<button
								type="button"
								className="plain name"
								onClick={() => {
									pick(s);
									show("Month");
								}}
							>
								{day(s).toLocaleDateString("en", {
									timeZone: "UTC",
									month: "long",
								})}
							</button>
							{cells(s, add(month(s, 1), -1), true)}
						</div>
					))}
				</div>
			) : wide ? (
				<div className="card flush">{cells(a, b, false)}</div>
			) : view === "Day" ? (
				<div className="dayGrid">
					<Card title="The day’s schedule" className="daySchedule">
						{timeline()}
					</Card>
					<div className="stack">
						{priorityCard}
						<Card title="Tasks">
							{!dayTasks.length && <p>Nothing on the list for this day.</p>}
							{dayTasks.map((x) => (
								<Task key={key(x)} c={c} x={x} />
							))}
							<button
								type="button"
								className="plain addLine"
								onClick={() => c.create("task", { start: d })}
							>
								<Plus />
								Add a task
							</button>
						</Card>
					</div>
					<div className="stack">
						<Card title="Habits">
							{!habits.some((x) => active(x, d)) && (
								<p>No habits on this day.</p>
							)}
							{d <= c.today
								? habits
										.filter((x) => active(x, d))
										.map((x) => <Checkin key={x.id} c={c} x={x} date={d} />)
								: habits
										.filter((x) => active(x, d))
										.map((x) => <p key={x.id}>{x.title}</p>)}
						</Card>
						{routines.length > 0 && d <= c.today && (
							<Card title="Routines">
								{routines.map((r) => (
									<RoutineList key={r.id} c={c} r={r} d={d} />
								))}
							</Card>
						)}
						{meals.length > 0 && (
							<Card title="Meals">
								{meals.map((x) => (
									<button
										type="button"
										className="plain line"
										key={x.id}
										onClick={() => c.lifeEdit(x)}
									>
										{x.title}
										<span>{x.slot}</span>
									</button>
								))}
							</Card>
						)}
					</div>
				</div>
			) : (
				<>
					{columns ? (
						<div className="weekGrid">
							{range.map((s) => (
								<fieldset
									className="card"
									key={s}
									onDragOver={(e) => e.preventDefault()}
									onDrop={(e) => drop(e, s, "")}
								>
									{dayHead(s)}
									{[...(blocks.get(s) || [])]
										.sort(
											(x, y) =>
												+(x.start < 0) - +(y.start < 0) || x.start - y.start,
										)
										.map((t) =>
											t.x.kind === "task" ? (
												<div
													className="pairTick"
													key={`${key(t.x as Item)}${t.label}${t.start}`}
												>
													<Tick
														on={done(t.x as Item)}
														label={`${done(t.x as Item) ? "Reopen" : "Complete"} ${t.x.title}`}
														toggle={() => {
															const x = t.x as Item;
															c.run(() =>
																c.update(x, {
																	status: done(x) ? states[0] : states[2],
																}),
															);
														}}
													/>
													{block(t)}
												</div>
											) : (
												block(t)
											),
										)}
									<button
										type="button"
										className="plain addLine"
										aria-label={`Add task ${pretty(s)}`}
										onClick={() => c.create("task", { start: s })}
									>
										+ Add
									</button>
								</fieldset>
							))}
						</div>
					) : (
						<div className="card flush">{timeline()}</div>
					)}
					<div className="grid2">
						{priorityCard}
						<Card title="Habits">
							{habits.length ? (
								<HabitGrid
									c={c}
									list={habits}
									range={range}
									heads={(s) => dayName(s, "narrow")}
									sum={(_, n) => `${n} of 7`}
								/>
							) : (
								<p>No habits yet.</p>
							)}
						</Card>
					</div>
				</>
			)}
		</>
	);
}
