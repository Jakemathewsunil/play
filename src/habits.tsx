import { useState } from "react";
import { Repeat2 } from "lucide-react";
import { type Context, New } from "./work";
import {
	type Item,
	add,
	child,
	dates,
	diff,
	month,
	weekday,
} from "./product";
import { active, amount, begin, counts, stats, target, total, weekly } from "./stats";
import {
	Cap,
	Card,
	Chip,
	Columns,
	Cover,
	Head,
	Pick,
	Stepper,
	Tick,
	Track,
	dayName,
	long,
	monthName,
	span,
	useNarrow,
} from "./ui";
export function complete(c: Context, list: Item[], date: string) {
	c.run(() =>
		c.db.transaction("rw", c.db.rows, c.db.queue, async () => {
			for (const x of list) {
				if (!active(x, date) || x.archived) continue;
				const id = child("log", x, date);
				const need = target(x) - total(x, date, c.start, c.values);
				if ((await c.db.rows.get(id))?.value !== c.values.get(id))
					throw Error("Check-in changed. Review it and retry.");
				if (need > 0)
					await c.db.save(
						id,
						String(+(amount(x, date, c.values) + need).toFixed(3)),
					);
			}
		}),
	);
}
export function clear(c: Context, x: Item, date: string) {
	c.run(() => c.db.save(child("log", x, date), "0"));
}
const unit = (x: Item) =>
	x.measure || (x.metric === "Duration" ? "minutes" : "");
export function Checkin({ x, c, date }: { x: Item; c: Context; date: string }) {
	const met = total(x, date, c.start, c.values) >= target(x);
	const id = child("log", x, date);
	const value = amount(x, date, c.values);
	return (
		<div className="entry habitEntry">
			<button type="button" className="plain subject" onClick={() => c.open(x)}>
				{x.title}
				{x.metric !== "Binary" && (
					<small>
						{total(x, date, c.start, c.values)} / {target(x)} {unit(x)}{" "}
						{weekly(x) ? "this week" : ""}
					</small>
				)}
			</button>
			{x.metric !== "Binary" && (
				<form
					className="amount"
					key={id + value}
					onSubmit={(e) => {
						e.preventDefault();
						const n = Number(new FormData(e.currentTarget).get("value"));
						c.run(() => c.db.save(id, String(n)));
					}}
				>
					<input
						name="value"
						aria-label={`Amount on ${date} for ${x.title}`}
						type="number"
						required
						min="0"
						max="999999999"
						step={x.metric === "Count" ? 1 : 0.001}
						defaultValue={value}
					/>
					<button type="submit">Log</button>
				</form>
			)}
			<Tick
				square
				on={met}
				disabled={met && !value}
				label={
					(met
						? date === c.today
							? "Clear today for "
							: `Clear ${date} for `
						: "Check in ") + x.title
				}
				toggle={() => (met ? clear(c, x, date) : complete(c, [x], date))}
			/>
		</div>
	);
}
// Every habit against a run of dates. Used on Habits, Plan and Reset.
// Any day can be checked, unless `locked` keeps it to scheduled days so far.
export function HabitGrid({
	c,
	list,
	range,
	heads,
	sum,
	locked = false,
}: {
	c: Context;
	list: Item[];
	range: string[];
	heads: (d: string) => string;
	sum: (x: Item, n: number) => string;
	locked?: boolean;
}) {
	return (
		<table
			className="habitGrid"
			style={{ "--n": range.length } as React.CSSProperties}
		>
			<thead>
				<tr>
					<th>
						<span className="hide">Habit</span>
					</th>
					{range.map((d) => (
						<th key={d} data-now={d === c.today || undefined}>
							<span className="hide">{long(d)}</span>
							<span aria-hidden="true">{heads(d)}</span>
						</th>
					))}
					<th>
						<span className="hide">Total</span>
					</th>
				</tr>
			</thead>
			<tbody>
				{list.map((x) => {
					let n = 0;
					return (
						<tr key={x.id}>
							<th scope="row">
								<button
									type="button"
									className="plain"
									onClick={() => c.open(x)}
								>
									{x.title}
								</button>
							</th>
							{range.map((d) => {
								const v = amount(x, d, c.values),
									on = weekly(x) ? v > 0 : v >= target(x);
								if (on) n++;
								return (
									<td key={d}>
										<button
											type="button"
											className="plain cell"
											data-on={on || undefined}
											data-part={(!on && v > 0) || undefined}
											data-now={d === c.today || undefined}
											aria-pressed={on}
											disabled={locked && !(active(x, d) && d <= c.today)}
											aria-label={`${x.title}, ${long(d)}`}
											title={`${long(d)}${v ? ` · ${v} ${unit(x)}` : ""}`}
											onClick={() =>
												v > 0 && on
													? clear(c, x, d)
													: weekly(x)
														? c.run(() =>
																c.db.save(child("log", x, d), String(v + 1)),
															)
														: c.run(() =>
																c.db.save(
																	child("log", x, d),
																	String(target(x)),
																),
															)
											}
										/>
									</td>
								);
							})}
							<td className="sum">{sum(x, n)}</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}
function months(c: Context, x: Item) {
	const from = begin(x, c.values);
	return Array.from({ length: 6 }, (_, i) => {
		const first = month(c.today, i - 5),
			last = add(month(first, 1), -1),
			end = last < c.today ? last : c.today;
		const days = dates(first, end).filter((d) => counts(x, d, c.values, from));
		const value = !days.length
			? 0
			: weekly(x)
				? Math.min(
						1,
						days.reduce((n, d) => n + amount(x, d, c.values), 0) /
							((target(x) * dates(first, end).length) / 7),
					)
				: days.filter((d) => amount(x, d, c.values) >= target(x)).length /
					days.length;
		return {
			label: monthName(first, "narrow"),
			value,
			now: i === 5,
		};
	});
}
function pattern(c: Context, x: Item) {
	const past = add(c.today, -55);
	const hits = dates(past, c.today).filter((d) => amount(x, d, c.values) > 0);
	if (!hits.length)
		return x.start > c.today ? "Starts soon" : "Tap a day to get going";
	const from = [hits[0], x.start > past ? x.start : past].sort()[0];
	const perWeek = Math.round(
		hits.length / Math.max(1, (diff(c.today, from) + 1) / 7),
	);
	const count = Array(7).fill(0);
	for (const d of hits) count[weekday(d)]++;
	const best = count.indexOf(Math.max(...count));
	const often =
		perWeek >= 7
			? "Almost every day"
			: perWeek < 1
				? "Now and then"
				: `About ${perWeek} a week`;
	// 4 January 1970 was a Sunday.
	return hits.length < 4
		? often
		: `${often}, mostly on ${dayName(add("1970-01-04", best), "long")}s`;
}
export function Habits({ c }: { c: Context }) {
	const [end, set] = useState(c.today);
	const small = useNarrow(560),
		medium = useNarrow(1100);
	const size = small ? 7 : medium ? 14 : 30;
	const range = dates(add(end, 1 - size), end);
	const list = c.habits.filter((x) => !x.archived),
		archived = c.habits.filter((x) => x.archived);
	const measured = list.filter((x) => x.metric !== "Binary" && active(x, end));
	return (
		<>
			<Head
				title="Habits"
				sub="Tap a day when you did it. A missed day is just a gap."
				info="Streaks and rates skip rest days and the current unfinished period. Weekly targets count once per week."
				right={<New c={c} kind="habit" />}
			/>
			<div className="toolbar">
				<Stepper
					label={span(range[0], end)}
					prev={() => set(add(end, -size))}
					next={() =>
						set(add(end, size) > c.today ? c.today : add(end, size))
					}
					stop={end >= c.today}
				>
					<Pick
						label="Check-in date"
						type="date"
						max={c.today}
						value={end}
						change={set}
					/>
				</Stepper>
			</div>
			<Card>
				{list.length ? (
					<HabitGrid
						c={c}
						list={list}
						range={range}
						heads={(d) => String(+d.slice(8))}
						sum={(_, n) => `${n} ${n === 1 ? "day" : "days"}`}
					/>
				) : (
					<p>Create a habit to start tracking.</p>
				)}
			</Card>
			{measured.length > 0 && (
				<Card title="Amounts" right={<small>{long(end)}</small>}>
					<div className="cols2">
						{measured.map((x) => (
							<Checkin key={x.id} c={c} x={x} date={end} />
						))}
					</div>
				</Card>
			)}
			{list.length > 0 && <Cap>How it’s going</Cap>}
			<div className="grid4">
				{list.map((x) => {
					const s = stats(x, c.today, c.start, c.values);
					return (
						<article className="card tileCard" key={x.id}>
							<Cover c={c} title={x.title} />
							<button
								type="button"
								className="plain name"
								onClick={() => c.open(x)}
							>
								{x.title}
							</button>
							<div className="chips">
								<Chip>
									{weekly(x)
										? `${target(x)} ${unit(x) || "times"} a week`
										: x.days.length || x.rest.length || x.interval > 1
											? "A few times a week"
											: "Every day"}
								</Chip>
							</div>
							{x.notes && <p className="clamp">{x.notes}</p>}
							<div className="slim">
								<Columns data={months(c, x)} max={1} height={52} />
							</div>
							<p className="strongish">{pattern(c, x)}</p>
							<details>
								<summary>
									Current {s.current} · Longest {s.longest}{" "}
									{weekly(x) ? "weeks" : "days"}
								</summary>
								<small>
									Week {s.week}
									<br />
									Month {s.month}
									<br />
									Year {s.year}
									<br />
									Overall {s.all}
								</small>
							</details>
						</article>
					);
				})}
			</div>
			{archived.length > 0 && (
				<Card title="Archive">
					<div className="bar">
						{archived.map((x) => (
							<button
								type="button"
								key={x.id}
								onClick={() => c.run(() => c.update(x, { archived: false }))}
							>
								Restore {x.title}
							</button>
						))}
					</div>
				</Card>
			)}
		</>
	);
}
export function RoutineList({ c, r, d }: { c: Context; r: Item; d: string }) {
	const list = r.members.flatMap((id) =>
		c.habits.filter((x) => x.id === id && !x.archived && active(x, d)),
	);
	const met = (x: Item) => total(x, d, c.start, c.values) >= target(x);
	const n = list.filter(met).length;
	return (
		<div className="routine">
			<div className="routineHead">
				<button type="button" className="plain name" onClick={() => c.open(r)}>
					{r.title}
				</button>
				<small>
					{n} of {list.length}
				</small>
				<Track label={r.title} value={n} max={list.length} />
			</div>
			{!list.length && <p>No scheduled habits.</p>}
			{list.map((x) => (
				<div className="soft" key={x.id}>
					<Tick
						on={met(x)}
						disabled={met(x) && !amount(x, d, c.values)}
						label={(met(x) ? "Clear today for " : "Check in ") + x.title}
						toggle={() => (met(x) ? clear(c, x, d) : complete(c, [x], d))}
					/>
					<span className={met(x) ? "checked" : ""}>{x.title}</span>
					{x.metric !== "Binary" && (
						<Chip line>
							{target(x)} {unit(x)}
						</Chip>
					)}
				</div>
			))}
			{list.length > 0 && n < list.length && (
				<button type="button" onClick={() => complete(c, list, d)}>
					Complete routine
				</button>
			)}
		</div>
	);
}
export function Routines({ c }: { c: Context }) {
	const [d, set] = useState(c.today);
	const routines = c.items.filter((x) => x.kind === "routine");
	return (
		<>
			<Head
				title="Routines"
				sub="Small steps in the same order, so you don’t have to think."
				info="A routine is an ordered group of your habits. Ticking a step here ticks the habit too."
				right={!!c.habits.length && <New c={c} kind="routine" />}
			/>
			<div className="toolbar">
				<Stepper
					label={d === c.today ? "Today" : `${dayName(d, "long")} ${long(d)}`}
					prev={() => set(add(d, -1))}
					next={() => set(add(d, 1))}
					stop={d >= c.today}
				>
					<Pick
						label="Routine date"
						type="date"
						max={c.today}
						value={d}
						change={set}
					/>
				</Stepper>
			</div>
			{!routines.length && (
				<Card>
					<p>
						<Repeat2 />{" "}
						{c.habits.length
							? "Group habits into an ordered routine."
							: "Create a few habits first, then group them into a routine here."}
					</p>
				</Card>
			)}
			<div className="grid3">
				{routines.map((r) => (
					<section className="card" key={r.id}>
						<RoutineList c={c} r={r} d={d} />
					</section>
				))}
			</div>
		</>
	);
}
