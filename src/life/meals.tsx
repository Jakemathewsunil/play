import { useState } from "react";
import { Plus } from "lucide-react";
import type { Context } from "../work";
import { add, dates, week } from "../product";
import {
	Cap,
	Card,
	Chip,
	Cover,
	Emoji,
	Head,
	Pick,
	Seg,
	Stepper,
	dayName,
	emoji,
	long,
	span,
	toneOf,
} from "../ui";
import {
	batch,
	copyMeals,
	create,
	dailyMeals,
	type Life,
	make,
	rows,
	save,
	schema,
} from "./model";
const slots = schema.meal.slot.split("|");
export function Meals({ c }: { c: Context }) {
	const [day, set] = useState(c.today),
		[to, target] = useState(add(c.today, 1)),
		[notice, say] = useState(""),
		[slot, filter] = useState("All");
	const first = week(day, c.start),
		last = add(first, 6),
		range = dates(first, last);
	function copy(from: string, destination: string, n: number) {
		const list = copyMeals(rows(c, "meal"), from, destination, n);
		c.run(async () => {
			await batch(c, list);
			say(
				list.length ? `Meals copied · ${list.length}` : "Nothing new to copy.",
			);
			set(destination);
		});
	}
	const today = dailyMeals(c, c.today);
	const tonight =
		today.find((x) => x.slot === "Dinner") || today[today.length - 1];
	// "Your meals" is built from what has been planned before.
	const book = new Map<string, Life[]>();
	for (const x of rows(c, "meal")) {
		const k = `${x.slot}/${x.title.trim().toLowerCase()}`;
		book.set(k, [...(book.get(k) || []), x]);
	}
	const recipes = [...book.values()]
		.filter((list) => slot === "All" || list[0].slot === slot)
		.sort(
			(a, b) =>
				b.length - a.length ||
				slots.indexOf(a[0].slot) - slots.indexOf(b[0].slot) ||
				a[0].title.localeCompare(b[0].title),
		);
	function plan(list: Life[], d: string) {
		const planned = list.find((x) => x.date === d);
		// A meal with notes opens instead, so nothing written is lost by a tap.
		if (planned?.notes) c.lifeEdit(planned);
		else if (planned) c.run(() => save(c, planned, true));
		else
			c.run(() =>
				save(
					c,
					make("meal", d, { title: list[0].title, slot: list[0].slot }),
				),
			);
	}
	return (
		<>
			<Head
				title="Meals"
				sub="Plan a few meals and the week feels lighter."
				right={
					<button
						type="button"
						className="primary"
						onClick={() => create(c, "meal", { date: day })}
					>
						<Plus />
						New meal
					</button>
				}
			/>
			<div className="toolbar">
				<Stepper
					label={span(first, last)}
					prev={() => set(add(day, -7))}
					next={() => set(add(day, 7))}
					names={["Previous week", "Next week"]}
				>
					<Pick label="Meals week" type="date" value={day} change={set} />
				</Stepper>
				{(c.today < first || c.today > last) && (
					<button type="button" className="pill" onClick={() => set(c.today)}>
						Today
					</button>
				)}
			</div>
			<Card>
				<div className="mealGrid">
					<span />
					{range.map((d) => (
						<div
							className="mealDay"
							key={d}
							data-now={d === c.today || undefined}
						>
							<h2 className="cap">{dayName(d)}</h2>
							<span>{+d.slice(8)}</span>
						</div>
					))}
					{slots.map((s) => (
						<div className="mealRow" key={s}>
							<h2 className="cap">{s}</h2>
							{range.map((d) => {
								const list = dailyMeals(c, d).filter((x) => x.slot === s);
								return (
									<div className="mealCell" key={d}>
										<span className="mealWhen">
											{dayName(d)} {+d.slice(8)}
										</span>
										{list.map((x) => (
											<button
												type="button"
												className={`plain meal ${toneOf(x.title.toLowerCase())}`}
												key={x.id}
												onClick={() => c.lifeEdit(x)}
											>
												{x.title}
											</button>
										))}
										<button
											type="button"
											className={
												list.length ? "plain addMeal more" : "plain addMeal"
											}
											aria-label={`Add ${s} ${d}`}
											onClick={() => create(c, "meal", { date: d, slot: s })}
										>
											+
										</button>
									</div>
								);
							})}
						</div>
					))}
				</div>
			</Card>
			<div className="grid2 mealSide">
				<Card title="Tonight" right={<small>{long(c.today)}</small>}>
					{tonight ? (
						<div className="tonight">
							<Cover c={c} title={tonight.title} icon={emoji(tonight.title, "🍽️")} />
							<div>
								<h3>{tonight.title}</h3>
								<small>{tonight.slot}</small>
								{tonight.notes && <p className="clamp">{tonight.notes}</p>}
								<button type="button" onClick={() => c.lifeEdit(tonight)}>
									Open
								</button>
							</div>
						</div>
					) : (
						<p>Nothing planned for today yet.</p>
					)}
				</Card>
				<Card title="Copy meals">
					<div className="bar">
						<label>
							From
							<input
								type="date"
								value={day}
								onChange={(e) => {
									if (e.target.value) set(e.target.value);
								}}
							/>
						</label>
						<label>
							To
							<input
								type="date"
								value={to}
								onChange={(e) => target(e.target.value)}
							/>
						</label>
						<button
							type="button"
							disabled={!to || day === to}
							onClick={() => copy(day, to, 1)}
						>
							Copy day
						</button>
						<button
							type="button"
							className="primary"
							onClick={() => copy(add(first, -7), first, 7)}
						>
							Duplicate previous week
						</button>
					</div>
					<small>
						Existing meals stay in place. Matching names in the same slot are
						skipped.
					</small>
					<p role="status">{notice}</p>
				</Card>
			</div>
			<div className="toolbar">
				<Cap>Your meals</Cap>
				<Seg
					label="Meal type"
					options={["All", ...slots]}
					value={slot}
					change={filter}
				/>
			</div>
			{!recipes.length && (
				<Card>
					<p>Meals you plan are kept here, ready to use again.</p>
				</Card>
			)}
			<div className="grid4">
				{recipes.slice(0, 24).map((list) => {
					const x = list[0];
					return (
						<article className="card tileCard" key={x.id}>
							<Cover c={c} title={x.title} icon={emoji(x.title, "🍽️")} />
							<h3 className="name">{x.title}</h3>
							<div className="chips">
								<Chip>{x.slot}</Chip>
								<small>
									planned {list.length}{" "}
									{list.length === 1 ? "time" : "times"}
								</small>
							</div>
							<fieldset className="weekDots" aria-label={`Plan ${x.title}`}>
								{range.map((d) => (
									<button
										type="button"
										className="plain"
										key={d}
										aria-label={`${x.title}, ${long(d)}`}
										aria-pressed={list.some((y) => y.date === d)}
										onClick={() => plan(list, d)}
									>
										{dayName(d, "narrow")}
									</button>
								))}
							</fieldset>
						</article>
					);
				})}
			</div>
		</>
	);
}
export const MealLine = ({ c, x }: { c: Context; x: Life }) => (
	<button type="button" className="plain line" onClick={() => c.lifeEdit(x)}>
		<Emoji>{emoji(x.title, "🍽️")}</Emoji>
		<b>
			{x.slot} · {x.title}
		</b>
	</button>
);
