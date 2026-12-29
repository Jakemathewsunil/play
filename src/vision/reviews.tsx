import { type ReactNode, useMemo, useState } from "react";
import { Flag } from "lucide-react";
import { HabitGrid } from "../habits";
import type { Context } from "../work";
import {
	Cap,
	Card,
	Capture,
	Chip,
	Cover,
	Emoji,
	Head,
	Pick,
	Seg,
	Stepper,
	Tick,
	Track,
	dayName,
	emoji,
	long,
	monthName,
	short,
	span,
	toneOf,
} from "../ui";
import {
	add,
	fresh,
	type Item,
	states,
	week,
	dates,
	day,
	month,
	weekday,
	weekdays,
	key,
	done,
	pretty,
} from "../product";
import { active, amount, target } from "../stats";
import { type Doc, type Marker, all, hit, persist, make, score } from "./model";
import { LifeWheel, lifeAreas, mood } from "./wheel";
import { type Period, summary, agenda, prompts, range } from "./summary";
function Lines({ list }: { list: string[] }) {
	return (
		<ul className="figures">
			{list.map((line, i) => (
				<li key={line + String(i)}>{line}</li>
			))}
		</ul>
	);
}
/** Long lists stay closed until opened. */
function Fold({
	n,
	word,
	children,
}: {
	n: number;
	word: string;
	children: ReactNode;
}) {
	if (n < 5) return children;
	return (
		<details>
			<summary>
				Show {n} {word}
			</summary>
			{children}
		</details>
	);
}
function Review({
	c,
	d,
	period,
	plan,
}: {
	c: Context;
	d: string;
	period: Period;
	plan?: Doc<"plan">;
}) {
	const { start, end } = range(period, d, c.start);
	const [answers, set] = useState(() => prompts.map(() => "")),
		[questions, change] = useState(prompts);
	const [saving, lock] = useState(false),
		[message, say] = useState("");
	const { lines, unfinished } = useMemo(
		() => summary(c, start, end),
		[c, start, end],
	);
	const weekly = period === "Weekly";
	const next = weekly ? agenda(c, add(end, 1), add(end, 7)) : [];
	const history = all(c, "review")
		.filter((x) => x.period === period)
		.sort((a, b) => b.created.localeCompare(a.created));
	const backlog = weekly
		? c.tasks.filter(
				(t) =>
					!done(t) &&
					!unfinished.some((x) => key(x) === key(t)) &&
					((!t.start && !t.due) || (t.due && t.due < start)),
			)
		: [];
	const snapshot = [
		...lines,
		...(plan
			? [
					...plan.quarters.flatMap((text, i) =>
						text &&
						(period === "Annual" ||
							i === Math.floor((Number(start.slice(5, 7)) - 1) / 3))
							? [`Q${i + 1} · ${text}`]
							: [],
					),
					...plan.dates
						.filter((m) => m.date >= start && m.date <= end)
						.map((m) => `${m.date} · ${m.title}`),
					...(plan.achievements ? [`Achievements · ${plan.achievements}`] : []),
				]
			: []),
	];
	async function save() {
		lock(true);
		say("");
		try {
			await persist(
				c,
				make("review", c.today, {
					title: `${period} review · ${start}`,
					period,
					start,
					end,
					answers: questions.map((q, i) => `${q} — ${answers[i]}`),
					snapshot,
				}),
			);
			say("Review saved on this device.");
		} catch (e) {
			say((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<>
			<Card
				title={`${period} review`}
				right={<small>{span(start, end)}</small>}
			>
			<small>
				Counts use the selected dates. Goal and project percentages reflect
				current progress. Saving freezes these figures and your reflections.
			</small>
			{weekly ? (
				<details>
					<summary>See the figures ({snapshot.length})</summary>
					<Lines list={snapshot} />
				</details>
			) : (
				<Lines list={snapshot} />
			)}
			</Card>
			{weekly && (
				<div className="grid2">
					<Card title="Reschedule unfinished tasks">
					<small>
						Open a task to set its date and time. For a repeating task this
						edits one occurrence.
					</small>
					{!unfinished.length && !backlog.length && <p>Nothing to move.</p>}
					<Fold n={unfinished.length + backlog.length} word="unfinished">
					{[...unfinished, ...backlog].map((t) => (
						<button
							type="button"
							className="plain line"
							key={key(t)}
							onClick={() => c.open(t)}
						>
							{t.title}
							<span>{t.start || t.due ? pretty(t.start || t.due) : "Inbox"} · Reschedule</span>
						</button>
					))}
					</Fold>
					</Card>
					<Card title="Next week">
					{!next.length && <p>No upcoming events or deadlines.</p>}
					<Fold n={next.length} word="coming up">
					{next.map((x, i) => (
						<button
							type="button"
							className="plain line"
							key={x.date + x.name + String(i)}
							onClick={x.open}
						>
							{x.name}
							<span>{pretty(x.date)}</span>
						</button>
					))}
					</Fold>
					</Card>
				</div>
			)}
			<Card title="Reflection" className="graph">
			<details>
				<summary>Edit prompts</summary>
				{questions.map((q, i) => (
					<label key={prompts[i]}>
						Prompt {i + 1}
						<input
							maxLength={100}
							value={q}
							onChange={(e) =>
								change(questions.map((s, j) => (i === j ? e.target.value : s)))
							}
						/>
					</label>
				))}
			</details>
			<div className="pair">
				{questions.map((q, i) => (
					<label key={prompts[i]}>
						{q || prompts[i]}
						<textarea
							rows={3}
							maxLength={5000}
							value={answers[i]}
							onChange={(e) => {
								say("");
								set(answers.map((s, j) => (i === j ? e.target.value : s)));
							}}
						/>
					</label>
				))}
			</div>
			<button
				type="button"
				className="primary"
				disabled={saving}
				onClick={save}
			>
				Save {period.toLowerCase()} review
			</button>
			<p role="status">{message}</p>
			</Card>
			<Card title="Saved reviews">
			{!history.length && <p>No {period.toLowerCase()} reviews saved yet.</p>}
			{history.map((x) => (
				<details key={x.id}>
					<summary>
						{x.title} ·{" "}
						{new Date(x.created).toLocaleString(undefined, {
							timeZone: c.zone,
						})}
					</summary>
					<Lines list={x.snapshot} />
					{x.answers.map((text, i) => (
						<p key={prompts[i]}>{text}</p>
					))}
					<button
						type="button"
						onClick={() => {
							if (confirm("Delete this saved review?"))
								c.run(() => persist(c, x, true));
						}}
					>
						Delete review
					</button>
				</details>
			))}
			</Card>
		</>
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
export function Reset({ c }: { c: Context }) {
	const [d, set] = useState(c.today);
	const start = week(d, c.start),
		end = add(start, 6),
		range = dates(start, end),
		current = week(c.today, c.start) === start;
	const planned = c.tasks.filter(
		(t) => (t.start || t.due) >= start && (t.start || t.due) <= end,
	);
	const finished = planned.filter(done),
		open = planned.filter((t) => !done(t));
	const chores = planned.filter((t) => t.house);
	const inbox = c.tasks
		.filter((t) => !done(t) && !t.start && !t.due)
		.sort((a, b) => b.created.localeCompare(a.created));
	const steps = all(c, "goal")
		.map((g) => ({
			g,
			n:
				g.milestones.filter((m) => {
					const at = hit(m) ? (m.history.at(-1) || "").slice(0, 10) : "";
					return at >= start && at <= end;
				}).length + finished.filter((t) => t.goal === g.id).length,
		}))
		.filter((x) => x.n);
	const next = add(week(c.today, c.start), 6);
	// biome-ignore lint/correctness/noComponentHookFactories: it holds no state
	const Row = ({ t, action }: { t: Item; action: string }) => (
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
	return (
		<>
			<Head
				title="Reset"
				sub="Look back at the week and get ready for the next one."
				right={<Chip>Next reset {`${dayName(next)} ${short(next)}`}</Chip>}
			/>
			<div className="toolbar">
				<Stepper
					label={span(start, end)}
					prev={() => set(add(d, -7))}
					next={() => set(add(d, 7))}
					names={["Previous week", "Next week"]}
				>
					<Pick label="Review week" type="date" value={d} change={set} />
				</Stepper>
				{!current && (
					<button type="button" className="pill" onClick={() => set(c.today)}>
						This week
					</button>
				)}
			</div>
			<Cap>Your reset</Cap>
			<div className="grid3">
				<Card
					title="Tidy up"
					right={
						<>
							<small>
								{chores.filter(done).length} of {chores.length}
							</small>
							<Track
								label="Chores done"
								value={chores.filter(done).length}
								max={chores.length}
							/>
						</>
					}
				>
					{!chores.length && (
						<p>Chores from Household that fall in this week show up here.</p>
					)}
					{chores.map((t) => (
						<div className="soft" key={key(t)}>
							<Tick
								on={done(t)}
								label={`${done(t) ? "Reopen" : "Complete"} ${t.title}`}
								toggle={() =>
									c.run(() =>
										c.update(t, { status: done(t) ? states[0] : states[2] }),
									)
								}
							/>
							<span className={done(t) ? "checked" : ""}>{t.title}</span>
							<small>{dayName(t.start || t.due)}</small>
						</div>
					))}
				</Card>
				<Card title="Empty your head" className="graph">
					<ul className="thoughts">
						{inbox.slice(0, 8).map((t) => (
							<li key={key(t)}>{t.title}</li>
						))}
					</ul>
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
						<Row key={key(t)} t={t} action="Make a plan" />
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
			<Cap>
				{current ? "This week" : "That week"} <small>{span(start, end)}</small>
			</Cap>
			<div className="grid2">
				<Card title="Tasks, goals and projects">
					<p className="figure">
						{finished.length} of {planned.length}
						<small>planned tasks done</small>
					</p>
					<div className="beads" aria-hidden="true">
						{planned.slice(0, 40).map((t, i) => (
							<i key={key(t)} data-on={i < finished.length || undefined} />
						))}
					</div>
					{open.length > 0 && (
						<div className="cardHead">
							<h3 className="cap">Not done</h3>
							<small>{open.length} left</small>
						</div>
					)}
					{open.slice(0, 2).map((t) => (
						<Row key={key(t)} t={t} action="Pick a day" />
					))}
					{steps.length > 0 && (
						<div className="chips">
							{steps.map(({ g, n }) => (
								<button
									type="button"
									className="pill"
									key={g.id}
									onClick={() => c.edit(g)}
								>
									{g.title} ×{n}
								</button>
							))}
						</div>
					)}
				</Card>
				<Card title="Habits">
					{c.habits.some((x) => !x.archived) ? (
						<HabitGrid
							c={c}
							list={c.habits.filter((x) => !x.archived)}
							range={range}
							heads={(s) => dayName(s, "narrow")}
							sum={(_, n) => `${n} of 7`}
						/>
					) : (
						<p>No habits yet.</p>
					)}
				</Card>
			</div>
			<Review c={c} key={start} d={d} period="Weekly" />
		</>
	);
}
function Plan({ c, initial }: { c: Context; initial: Doc<"plan"> }) {
	const [x, set] = useState(initial),
		[base, setBase] = useState(c);
	const [busy, lock] = useState(false),
		[error, fail] = useState("");
	function patch(p: Partial<typeof x>) {
		fail("");
		set({ ...x, ...p });
	}
	async function save() {
		if (
			x.dates.some((m) => !m.title.trim() || !m.date.startsWith(`${x.year}-`))
		) {
			fail("Enter a title and a date in this year for each entry.");
			return;
		}
		lock(true);
		try {
			await persist(base, x);
			const row = await c.db.rows.get(x.id);
			if (row?.value)
				setBase({ ...c, values: new Map(c.values).set(x.id, row.value) });
			fail("Plan saved.");
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<>
			<div className="grid2">
			<Card title="Annual goals">
			<button
				type="button"
				onClick={() =>
					c.edit(make("goal", `${x.year}-01-01`, { end: `${x.year}-12-31` }))
				}
			>
				New annual goal
			</button>
			{all(c, "goal").map((g) => (
				<label key={g.id} className="tick">
					<input
						type="checkbox"
						checked={x.goals.includes(g.id)}
						onChange={(e) =>
							patch({
								goals: e.target.checked
									? [...x.goals, g.id]
									: x.goals.filter((id) => g.id !== id),
							})
						}
					/>
					{g.title} · {score(g)}%
				</label>
			))}
			</Card>
			<Card title="Quarterly objectives and plans">
			<div className="pair">
				{x.quarters.map((q, i) => (
					<label key={["Q1", "Q2", "Q3", "Q4"][i]}>
						Q{i + 1}
						<textarea
							rows={4}
							value={q}
							maxLength={5000}
							onChange={(e) =>
								patch({
									quarters: x.quarters.map((s, j) =>
										i === j ? e.target.value : s,
									),
								})
							}
						/>
					</label>
				))}
			</div>
			</Card>
			</div>
			<Card title="Important dates and monthly milestones">
			{x.dates.map((m) => {
				const change = (p: Partial<Marker>) =>
					patch({ dates: x.dates.map((y) => (m === y ? { ...m, ...p } : y)) });
				return (
					<div key={m.id} className="bar">
						<select
							aria-label="Entry type"
							value={m.type}
							onChange={(e) =>
								change({ type: e.target.value as Marker["type"] })
							}
						>
							<option>Important date</option>
							<option>Milestone</option>
						</select>
						<input
							aria-label="Entry title"
							maxLength={200}
							value={m.title}
							onChange={(e) => change({ title: e.target.value })}
						/>
						<input
							type="date"
							aria-label="Entry date"
							value={m.date}
							min={`${x.year}-01-01`}
							max={`${x.year}-12-31`}
							onChange={(e) => change({ date: e.target.value })}
						/>
						<button
							type="button"
							onClick={() => patch({ dates: x.dates.filter((y) => y !== m) })}
						>
							Remove
						</button>
					</div>
				);
			})}
			<button
				type="button"
				onClick={() =>
					patch({
						dates: [
							...x.dates,
							{
								id: crypto.randomUUID(),
								date: `${x.year + c.today.slice(4, 8)}01`,
								title: "",
								type: "Important date",
							},
						],
					})
				}
			>
				Add date
			</button>
			<label>
				Annual achievements
				<textarea
					rows={4}
					maxLength={10000}
					value={x.achievements}
					onChange={(e) => patch({ achievements: e.target.value })}
				/>
			</label>
			<button type="button" disabled={busy} className="primary" onClick={save}>
				Save year plan
			</button>
			<p role="status">{error}</p>
			</Card>
		</>
	);
}
function Calendar({
	openPlan,
	c,
	d,
	choose,
	plan,
}: {
	c: Context;
	d: string;
	choose: (s: string) => void;
	openPlan: () => void;
	plan?: Doc<"plan">;
}) {
	const { start, end } = range("Annual", d, c.start);
	const events = useMemo(
		() => agenda(c, start, end, openPlan),
		[c, start, end, openPlan],
	);
	const counts = new Set(events.map((x) => x.date));
	const focus = events.filter((x) => x.date.slice(0, 7) === d.slice(0, 7));
	return (
		<Card>
			{plan?.goals.map((id) => {
				const g = all(c, "goal").find((x) => x.id === id);
				return (
					g && (
						<button type="button" className="pill" key={id} onClick={() => c.edit(g)}>
							{g.title} · {score(g)}%
						</button>
					)
				);
			})}
			{plan?.achievements && <p>{plan.achievements}</p>}
			<h2 className="cap">
				{day(d).toLocaleDateString("en", { month: "long", timeZone: "UTC" })}
			</h2>
			<small>
				Underlined dates have entries. Select a day to see its month.
			</small>
			{!focus.length && <p>No entries this month.</p>}
			{focus.map((e, i) => (
				<button
					type="button"
					className="plain line"
					key={e.date + e.name + String(i)}
					onClick={() => {
						choose(e.date);
						e.open();
					}}
				>
					{e.name}
					<span>{pretty(e.date)}</span>
				</button>
			))}
			<div className="year">
				{Array.from({ length: 12 }, (_, i) => month(start, i)).map((first) => (
					<div key={first}>
						<button type="button" className="plain name" onClick={() => choose(first)}>
							{day(first).toLocaleDateString("en", {
								month: "long",
								timeZone: "UTC",
							})}
						</button>
						<div className="month mini">
							{weekdays
								.map((_, i) => weekdays[(i + c.start) % 7])
								.map((w) => (
									<small key={w}>{w[0]}</small>
								))}
							{dates(first, add(month(first, 1), -1)).map((s) => (
								<button
									type="button"
									key={s}
									style={
										s === first
											? {
													gridColumnStart: ((weekday(s) - c.start + 7) % 7) + 1,
												}
											: undefined
									}
									className={counts.has(s) ? "plain num marked" : "plain num"}
									aria-label={day(s).toLocaleDateString("en-GB", {
										day: "numeric",
										month: "long",
										year: "numeric",
										timeZone: "UTC",
									})}
									aria-pressed={d === s}
									aria-current={s === c.today ? "date" : undefined}
									onClick={() => choose(s)}
								>
									{Number(s.slice(-2))}
								</button>
							))}
						</div>
					</div>
				))}
			</div>
		</Card>
	);
}
function Months({
	c,
	d,
	choose,
	openPlan,
}: {
	c: Context;
	d: string;
	choose: (s: string) => void;
	openPlan: () => void;
}) {
	const { start, end } = range("Annual", d, c.start);
	const entries = useMemo(() => {
		const list: { date: string; name: string; flag: boolean; open: () => void }[] =
			[];
		const put = (date: string, name: string, flag: boolean, open: () => void) => {
			if (date >= start && date <= end) list.push({ date, name, flag, open });
		};
		for (const g of all(c, "goal")) {
			if (g.status === "Archived") continue;
			put(g.completed || g.end, g.title, true, () => c.edit(g));
			for (const m of g.milestones)
				put(
					(hit(m) ? (m.history.at(-1) || "").slice(0, 10) : "") || m.due,
					m.title,
					false,
					() => c.edit(g),
				);
		}
		for (const b of all(c, "bucket"))
			if (b.status !== "Archived")
				put(b.completed || b.end, b.title, true, () => c.edit(b));
		for (const p of c.projects)
			put(p.completedOn || p.end, p.title, true, () => c.open(p));
		for (const p of all(c, "plan"))
			for (const m of p.dates)
				put(m.date, m.title, m.type === "Milestone", openPlan);
		for (const t of c.life)
			if (t.kind === "trip" && t.status !== "Cancelled")
				put(t.date, t.title, true, () => c.lifeEdit(t));
		return list.sort((a, b) => a.date.localeCompare(b.date));
	}, [c, start, end, openPlan]);
	return (
		<div className="monthCards">
			{Array.from({ length: 12 }, (_, i) => month(start, i)).map((m) => {
				const list = entries.filter((x) => x.date.slice(0, 7) === m.slice(0, 7));
				return (
					<section
						className="card"
						key={m}
						data-now={m === month(c.today) || undefined}
					>
						<button
							type="button"
							className="plain cap"
							onClick={() => choose(m)}
						>
							{monthName(m)}
						</button>
						{list.slice(0, 4).map((x, i) => (
							<button
								type="button"
								className={`plain entryChip ${toneOf(x.name)}`}
								key={x.name + String(i)}
								title={long(x.date)}
								onClick={x.open}
							>
								{x.flag && <Flag />}
								{x.name}
							</button>
						))}
						{list.length > 4 && (
							<button
								type="button"
								className="plain moreLink"
								onClick={() => choose(m)}
							>
								{list.length - 4} more
							</button>
						)}
					</section>
				);
			})}
		</div>
	);
}
function YearHabits({ c, d }: { c: Context; d: string }) {
	const { start, end } = range("Annual", d, c.start);
	const [id, pick] = useState("");
	const live = c.habits.filter((h) => !h.archived),
		list = id ? live.filter((h) => h.id === id) : live;
	const offset = (weekday(start) - c.start + 7) % 7;
	return (
		<Card
			title="Habits"
			right={
				<div className="chips">
					{live.map((h) => (
						<button
							type="button"
							className="pill"
							key={h.id}
							aria-pressed={h.id === id}
							onClick={() => pick(h.id === id ? "" : h.id)}
						>
							{h.title}
						</button>
					))}
				</div>
			}
		>
			{!live.length ? (
				<p>No habits yet.</p>
			) : (
				<section
					className="heatScroll"
					aria-label="Habits through the year"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region
					tabIndex={0}
				>
					<div
						className="heatYear"
						role="img"
						aria-label={`Days with ${id ? list[0]?.title : "habits"} done in ${start.slice(0, 4)}`}
					>
						{Array.from({ length: 12 }, (_, i) => month(start, i)).map((m) => (
							<small
								key={m}
								style={{
									gridColumn: `${Math.floor(((+day(m) - +day(start)) / 86400000 + offset) / 7) + 1} / span 4`,
								}}
							>
								{monthName(m, "short")}
							</small>
						))}
						{dates(start, end).map((s, i) => {
							const open = list.filter((h) => active(h, s)),
								met = open.filter((h) => amount(h, s, c.values) >= target(h));
							const level =
								s > c.today || !open.length
									? "off"
									: met.length
										? Math.ceil((4 * met.length) / open.length)
										: 0;
							return (
								<i
									key={s}
									data-n={level}
									title={`${long(s)} · ${met.length} of ${open.length}`}
									style={{
										gridColumn: Math.floor((i + offset) / 7) + 1,
										gridRow: ((i + offset) % 7) + 2,
									}}
								/>
							);
						})}
					</div>
				</section>
			)}
		</Card>
	);
}
function Areas({ c }: { c: Context }) {
	const areas = lifeAreas(c);
	const [id, pick] = useState("");
	const area = areas.find((a) => a.id === id) || areas[0];
	if (!area) return null;
	const rating = all(c, "rating")
		.filter((r) => r.area === area.id)
		.sort((a, b) => b.date.localeCompare(a.date))[0];
	const goals = all(c, "goal").filter(
		(g) => g.area === area.id && g.status !== "Archived",
	);
	const dreams = all(c, "bucket").filter(
		(b) => b.area === area.id && b.status !== "Archived",
	);
	return (
		<Card
			title="Life areas"
			right={
				<div className="chips">
					{areas.map((a) => (
						<button
							type="button"
							className="pill"
							key={a.id}
							aria-label={`Show ${a.title}`}
							aria-pressed={a === area}
							onClick={() => pick(a.id)}
						>
							{a.title}
						</button>
					))}
				</div>
			}
		>
			<div className="grid3">
				<div className="areaCard">
					<Cover c={c} id={dreams.find((b) => b.cover)?.cover} title={area.title} />
					<div className="bar">
						<b>{area.title}</b>
						{rating && <Chip>{mood(rating.score)}</Chip>}
					</div>
					{area.notes && <p>{area.notes}</p>}
				</div>
				<div className="well lined graph">
					<h3 className="cap">Dreams</h3>
					{!dreams.length && <p>Bucket list items for this area.</p>}
					{dreams.map((b) => (
						<button
							type="button"
							className={`plain line${b.status === "Completed" ? " checked" : ""}`}
							key={b.id}
							onClick={() => c.edit(b)}
						>
							{b.title}
						</button>
					))}
				</div>
				<div className="well lined">
					<h3 className="cap">Goals</h3>
					{!goals.length && <p>No goals in this area yet.</p>}
					{goals.map((g) => {
						const next = g.milestones.find((m) => !hit(m));
						return (
							<button
								type="button"
								className="plain goalLine"
								key={g.id}
								onClick={() => c.edit(g)}
							>
								<Emoji>{emoji(g.title)}</Emoji>
								<span>
									<span>
										<b>{g.title}</b>
										<span>{score(g)}%</span>
									</span>
									<Track label={g.title} value={score(g)} />
									{next && <small>Next: {next.title}</small>}
								</span>
							</button>
						);
					})}
				</div>
			</div>
		</Card>
	);
}
export function Year({ c }: { c: Context }) {
	const [d, choose] = useState(c.today),
		[view, set] = useState("Months");
	const year = Number(d.slice(0, 4));
	const plans = all(c, "plan").filter((p) => p.year === year);
	const [chosen, pick] = useState("");
	const plan = plans.find((p) => p.id === chosen) || plans[0];
	const initial = useMemo(
		() => plan || make("plan", `${year}-01-01`, { title: String(year) }),
		[plan, year],
	);
	return (
		<>
			<Head
				title="Your year"
				sub="Where your life is now, and where you’re taking it this year."
			/>
			<div className="toolbar">
				<div className="bar">
					<Stepper
						label={
							["Monthly", "Quarterly", "Calendar"].includes(view)
								? `${monthName(d)} ${year}`
								: String(year)
						}
						prev={() => choose(`${year - 1}-01-01`)}
						next={() => choose(`${year + 1}-01-01`)}
						names={["Previous year", "Next year"]}
					>
						<Pick
							label="Review month"
							type="month"
							value={d.slice(0, 7)}
							change={(v) => choose(`${v}-01`)}
						/>
					</Stepper>
					{String(year) === c.today.slice(0, 4) && (
						<small>
							{12 - +c.today.slice(5, 7)
								? `${12 - +c.today.slice(5, 7)} months to go`
								: "The last month of the year"}
						</small>
					)}
				</div>
				<Seg
					label="Year views"
					options={[
						"Months",
						"Calendar",
						"Plan",
						"Monthly",
						"Quarterly",
						"Annual",
					]}
					value={view}
					change={set}
				/>
			</div>
			{plans.length > 1 && (
				<label>
					Year plans from different devices
					<select value={plan.id} onChange={(e) => pick(e.target.value)}>
						{plans.map((p) => (
							<option key={p.id} value={p.id}>
								{new Date(p.created).toLocaleString()}
							</option>
						))}
					</select>
				</label>
			)}
			{view === "Months" ? (
				<>
					<Months
						c={c}
						d={d}
						choose={(m) => {
							choose(m);
							set("Calendar");
						}}
						openPlan={() => set("Plan")}
					/>
					<YearHabits c={c} d={d} />
					<Card title="Life wheel">
						<LifeWheel c={c} />
					</Card>
					<Areas c={c} />
				</>
			) : view === "Calendar" ? (
				<Calendar
					openPlan={() => set("Plan")}
					c={c}
					d={d}
					choose={choose}
					plan={plan}
				/>
			) : view === "Plan" ? (
				<Plan key={year + chosen} c={c} initial={initial} />
			) : (
				<Review
					key={view + d}
					c={c}
					d={d}
					plan={plan}
					period={view as Period}
				/>
			)}
		</>
	);
}
