import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { add, dates, done, month, week } from "../product";
import {
	Card,
	Chip,
	Columns,
	Cover,
	Emoji,
	Head,
	Pick,
	Seg,
	Stepper,
	Tick,
	Track,
	dayName,
	long,
	monthName,
	monthYear,
	short,
	span,
	useNarrow,
} from "../ui";
import type { Context } from "../work";
import { create } from "../life/model";
import { SavingGoals } from "../life/saveup";
import { Bucket } from "./bucket";
import {
	all,
	challengeStats,
	checkKey,
	type Doc,
	hit,
	make,
	type Milestone,
	persist,
	score,
} from "./model";
import { Reset, Year } from "./reviews";
import { Wheel } from "./wheel";
export default function Vision({ c }: { c: Context }) {
	switch (c.tab) {
		case "Weekly Reset":
			return <Reset c={c} />;
		case "Your Year":
			return <Year c={c} />;
		case "Bucket List":
			return <Bucket c={c} />;
		case "Life Wheel":
			return <Wheel c={c} />;
		case "Goals":
			return <Goals c={c} />;
		case "Challenges":
			return <Challenges c={c} />;
	}
}
type Goal = Doc<"goal">;
function toggle(c: Context, g: Goal, m: Milestone) {
	c.run(() =>
		persist(c, {
			...g,
			milestones: g.milestones.map((y) =>
				y === m
					? { ...m, history: [...m.history, new Date().toISOString()] }
					: y,
			),
		}),
	);
}
const reached = (m: Milestone) => (hit(m) ? (m.history.at(-1) ?? "") : "");
function Feature({ c, g }: { c: Context; g: Goal }) {
	const linked = c.items.filter((x) => x.goal === g.id);
	const tasks = c.tasks.filter((t) => t.goal === g.id);
	const next = g.milestones.filter((m) => !hit(m));
	const met = g.milestones.length - next.length;
	const months = Array.from({ length: 6 }, (_, i) => month(c.today, i - 3)).map(
		(d) => {
			const n =
				g.milestones.filter((m) => reached(m).slice(0, 7) === d.slice(0, 7))
					.length +
				tasks.filter((t) => t.completedOn?.slice(0, 7) === d.slice(0, 7))
					.length;
			return {
				label: monthName(d, "short"),
				value: n,
				text: d > c.today && !n ? "" : String(n),
				now: d === month(c.today),
			};
		},
	);
	return (
		<div className="feature">
			<div>
				<div className="featureTop">
					<Cover c={c} title={g.title} />
					<div>
						<h2>{g.title}</h2>
						<small>
							{[
								c.docs.find((y) => y.id === g.area)?.title,
								g.end && `By ${monthYear(g.end)}`,
							]
								.filter(Boolean)
								.join(" · ")}
						</small>
						<p className="figure">
							{g.milestones.length ? met : `${score(g)}%`}
							<small>
								{g.milestones.length
									? `of ${g.milestones.length} milestones`
									: "done"}
							</small>
						</p>
					</div>
				</div>
				{g.milestones.length > 0 && (
					<div className="segments">
						{g.milestones.map((m) => (
							<div key={m.id} data-on={hit(m) || undefined}>
								<i />
								<small>
									{hit(m) && <Check />}
									{m.due ? monthName(m.due, "short") : m.title}
								</small>
							</div>
						))}
					</div>
				)}
				<div className="bar">
					<button type="button" onClick={() => c.edit(g)}>
						Open goal
					</button>
					<button
						type="button"
						onClick={() => c.create("task", { goal: g.id })}
					>
						Link new task
					</button>
					<button
						type="button"
						onClick={() => c.create("project", { goal: g.id })}
					>
						Link new project
					</button>
				</div>
			</div>
			<div>
				<h2 className="cap">Next steps</h2>
				{!next.length && !linked.length && (
					<p>Open the goal to add milestones, or link a task.</p>
				)}
				{next.slice(0, 4).map((m) => (
					<div className="step" key={m.id}>
						<Tick on={false} label={m.title} toggle={() => toggle(c, g, m)} />
						<span>{m.title}</span>
						{m.due && <small>{short(m.due)}</small>}
					</div>
				))}
				{linked.length > 0 && (
					<div className="chips">
						{linked.map((x) => (
							<button
								type="button"
								className="pill"
								key={x.id}
								onClick={() => c.open(x)}
							>
								{x.title} · {x.status}
							</button>
						))}
					</div>
				)}
				<h2 className="cap">Each month</h2>
				<Columns data={months} height={64} />
			</div>
		</div>
	);
}
function Goals({ c }: { c: Context }) {
	const list = all(c, "goal").sort(
		(a, b) => +(b.status === "Active") - +(a.status === "Active"),
	);
	const [id, pick] = useState("");
	const chosen = list.find((g) => g.id === id) || list[0];
	const wins = [
		...list.flatMap((g) =>
			g.milestones
				.filter(hit)
				.map((m) => ({
					id: m.id,
					title: m.title,
					of: g.title,
					at: reached(m).slice(0, 10),
				})),
		),
		...list
			.filter((g) => g.completed)
			.map((g) => ({
				id: g.id,
				title: g.title,
				of: "Goal reached",
				at: g.completed,
			})),
		...c.tasks
			.filter((t) => t.goal && done(t) && t.completedOn)
			.map((t) => ({
				id: t.id + (t.occurrence || ""),
				title: t.title,
				of: list.find((g) => g.id === t.goal)?.title || "",
				at: t.completedOn || "",
			})),
	]
		.sort((a, b) => b.at.localeCompare(a.at))
		.slice(0, 5);
	return (
		<>
			<Head
				title="Goals"
				sub="Three to five is plenty. Small steps count."
				info="Progress is the share of milestones reached, or a percentage you set yourself. Linked tasks and projects never change it."
				right={
					<div className="bar">
						<button
							type="button"
							onClick={() => create(c, "saving", { date: add(c.today, 90) })}
						>
							<Plus />
							New savings goal
						</button>
						<button
							type="button"
							className="primary"
							onClick={() => c.edit(make("goal", c.today))}
						>
							<Plus />
							New goal
						</button>
					</div>
				}
			/>
			{!chosen ? (
				<Card>
					<p>
						Start with a goal. Track it by percentage or add milestones. Saving
						money for something? Use New savings goal.
					</p>
				</Card>
			) : (
				<>
					<div className="gridFeature">
						<Card>
							<div className="chips">
								{list.slice(0, 4).map((g) => (
									<button
										type="button"
										className="pill"
										key={g.id}
										aria-label={`Show ${g.title}`}
										aria-pressed={g === chosen}
										onClick={() => pick(g.id)}
									>
										{g.title}
									</button>
								))}
								{list.length > 4 && (
									<select
										aria-label="More goals"
										value={list.indexOf(chosen) > 3 ? chosen.id : ""}
										onChange={(e) => pick(e.target.value)}
									>
										<option value="">{list.length - 4} more</option>
										{list.slice(4).map((g) => (
											<option key={g.id} value={g.id}>
												{g.title}
											</option>
										))}
									</select>
								)}
							</div>
							<Feature c={c} g={chosen} />
						</Card>
						<Card title="Recent wins">
							{!wins.length && <p>Milestones you reach will collect here.</p>}
							{wins.map((w) => (
								<div className="win" key={w.id}>
									<Emoji>🎉</Emoji>
									<div>
										<p>{w.title}</p>
										<small>{w.of}</small>
									</div>
									<Chip>{monthName(w.at, "short")}</Chip>
								</div>
							))}
						</Card>
					</div>
					<div className="grid4">
						{list.map((g) => {
							const next = g.milestones.find((m) => !hit(m));
							const area = c.docs.find((y) => y.id === g.area)?.title;
							return (
								<article className="card tileCard" key={g.id}>
									<Cover c={c} title={g.title} />
									<button
										type="button"
										className="plain name"
										onClick={() => c.edit(g)}
									>
										{g.title}
									</button>
									<div className="chips">
										{area && <Chip line>{area}</Chip>}
										{g.end && <Chip>By {monthYear(g.end)}</Chip>}
										{g.status !== "Active" && (
											<Chip tone="sage">{g.status}</Chip>
										)}
									</div>
									{g.notes && <p className="clamp">{g.notes}</p>}
									<div className="trackRow">
										<Track label={g.title} value={score(g)} />
										<span>{score(g)}%</span>
									</div>
									{g.milestones.length > 0 && (
										<small>
											{g.milestones.filter(hit).length} of {g.milestones.length}{" "}
											steps done
										</small>
									)}
									<div className="nextStep">
										<small>Next step</small>
										{next ? (
											<div className="step">
												<Tick
													on={false}
													label={`${next.title} for ${g.title}`}
													toggle={() => toggle(c, g, next)}
												/>
												<span>{next.title}</span>
											</div>
										) : (
											<button
												type="button"
												className="plain addLine"
												onClick={() => c.edit(g)}
											>
												{g.milestones.length ? "All steps done" : "Add a step"}
											</button>
										)}
									</div>
								</article>
							);
						})}
					</div>
				</>
			)}
			<SavingGoals c={c} />
		</>
	);
}
type Challenge = Doc<"challenge">;
const runs = (x: Challenge, d: string) => d >= x.start && d <= x.end;
function Challenges({ c }: { c: Context }) {
	const [first, set] = useState(month(c.today)),
		[from, shift] = useState(week(c.today, c.start)),
		[only, filter] = useState("All");
	const narrow = useNarrow(700);
	const every = all(c, "challenge");
	const list = every.filter((x) =>
		only === "All" ? x.status !== "Archived" : x.id === only,
	);
	const on = (x: Challenge, d: string) => c.values.get(checkKey(x, d)) === "1";
	const flip = (x: Challenge, d: string) =>
		c.run(() => c.db.save(checkKey(x, d), on(x, d) ? "0" : "1"));
	const days = dates(from, add(from, 6));
	const today = list.filter((x) => runs(x, c.today));
	const last = add(month(first, 1), -1);
	const cells = narrow
		? dates(first, last)
		: dates(week(first, c.start), add(week(last, c.start), 6));
	return (
		<>
			<Head
				title="Challenges"
				sub="A little something every day, for a week or a month."
				right={
					<button
						type="button"
						className="primary"
						onClick={() => c.edit(make("challenge", c.today))}
					>
						<Plus />
						New challenge
					</button>
				}
			/>
			{!every.length ? (
				<Card>
					<p>Choose a date range and mark one check-in per day.</p>
				</Card>
			) : (
				<>
					<div className="toolbar">
						<Seg
							label="Filter challenges"
							options={[
								"All",
								...every.map((x) => [x.id, x.title] as [string, string]),
							]}
							value={only}
							change={filter}
						/>
						<Stepper
							label={monthYear(first)}
							prev={() => set(month(first, -1))}
							next={() => set(month(first, 1))}
							names={["Previous month", "Next month"]}
						>
							<Pick
								label="Challenge history"
								type="month"
								value={first.slice(0, 7)}
								change={(v) => set(`${v}-01`)}
							/>
						</Stepper>
					</div>
					<Card className="trio">
						<div className="well">
							<div className="cardHead">
								<h2 className="cap">Today</h2>
								<small>
									{dayName(c.today)} {short(c.today)}
								</small>
							</div>
							{!today.length && <p>No challenge runs today.</p>}
							{today.map((x) => (
								<div className="note" key={x.id}>
									<Tick
										on={on(x, c.today)}
										label={`${x.title} today`}
										toggle={() => flip(x, c.today)}
									/>
									<span>
										<span className={on(x, c.today) ? "checked" : ""}>
											{x.title}
										</span>
										<small>
											Day {dates(x.start, c.today).length} of{" "}
											{dates(x.start, x.end).length}
										</small>
									</span>
								</div>
							))}
						</div>
						<div className="well lined">
							<Stepper
								label={span(from, days[6])}
								prev={() => shift(add(from, -7))}
								next={() => shift(add(from, 7))}
								stop={from >= week(c.today, c.start)}
								names={["Previous week", "Next week"]}
							/>
							<Columns
								height={150}
								max={Math.max(
									1,
									...days.map((d) => list.filter((x) => runs(x, d)).length),
								)}
								data={days.map((d) => {
									const open = list.filter((x) => runs(x, d)),
										n = open.filter((x) => on(x, d)).length;
									return {
										label: dayName(d),
										value: n,
										text:
											d <= c.today && open.length ? `${n}/${open.length}` : "",
										now: d === c.today,
									};
								})}
							/>
						</div>
						<div className="strips">
							{list.map((x) => {
								const s = challengeStats(x, c.today, c.values);
								const past = days.filter((d) => runs(x, d) && d <= c.today);
								return (
									<div className="strip" key={x.id}>
										<div className="cardHead">
											<button
												type="button"
												className="plain cap"
												onClick={() => c.edit(x)}
											>
												{x.title}
											</button>
											<small>
												{past.filter((d) => on(x, d)).length} of {past.length}{" "}
												days
											</small>
										</div>
										<div className="week7">
											{days.map((d) => (
												<button
													type="button"
													className="plain"
													key={d}
													aria-label={`${dayName(d, "narrow")} ${!runs(x, d) || d > c.today ? "-" : on(x, d) ? "1/1" : "0/1"}, ${x.title} ${d}`}
													aria-pressed={on(x, d)}
													disabled={!runs(x, d) || d > c.today}
													onClick={() => flip(x, d)}
												>
													<b>{dayName(d, "narrow")}</b>{" "}
													{runs(x, d) && d <= c.today
														? on(x, d)
															? "1/1"
															: "0/1"
														: "-"}
												</button>
											))}
										</div>
										<small>
											{s.count} of {s.days} days · {s.remaining} to go · current{" "}
											{s.current}, longest {s.longest}
											{x.status !== "Active" && ` · ${x.status}`}
										</small>
									</div>
								);
							})}
						</div>
					</Card>
					<div className="card flush">
						<div className={narrow ? "monthGrid listed" : "monthGrid"}>
							{!narrow &&
								cells.slice(0, 7).map((d) => (
									<h2 className="cap" key={d}>
										{dayName(d)}
									</h2>
								))}
							{cells.map((d) => {
								const open = list.filter((x) => runs(x, d));
								if (narrow && !open.length) return null;
								return (
									<div
										key={d}
										data-now={d === c.today || undefined}
										data-out={d < first || d > last || undefined}
									>
										<small className="num">
											{narrow ? `${dayName(d)} ${long(d)}` : +d.slice(8)}
										</small>
										{open.map((x) => (
											<div
												className="mark"
												key={x.id}
												data-tone={every.indexOf(x) % 3}
											>
												<Tick
													on={on(x, d)}
													disabled={d > c.today}
													label={`${x.title}, ${long(d)}`}
													toggle={() => flip(x, d)}
												/>
												<span className={on(x, d) ? "checked" : ""}>
													{x.title}
												</span>
											</div>
										))}
									</div>
								);
							})}
						</div>
					</div>
				</>
			)}
		</>
	);
}
