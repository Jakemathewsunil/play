import { type Context, Task } from "../work";
import { add, done, key, expand } from "../product";
import { Plus } from "lucide-react";
import { Card, Chip, Emoji, Head, emoji, short } from "../ui";
export function Household({ c }: { c: Context }) {
	return (
		<>
			<Head
				title="Household"
				sub="Chores and upkeep, so the house looks after itself."
				info="These are regular tasks. Ticking one here also ticks it in Tasks and on your plan."
			/>
			<div className="grid2">
			{(["Chore", "Maintenance"] as const).map((house) => (
				<Card
					key={house}
					title={house === "Chore" ? "Chores" : "Maintenance"}
					right={
						<button
							type="button"
							onClick={() =>
								c.create("task", {
									house,
									start: c.today,
									repeat: house === "Chore" ? "Weekly" : "Monthly",
								})
							}
						>
							<Plus />
							New {house.toLowerCase()}
						</button>
					}
				>
					{!c.items.some((x) => x.kind === "task" && x.house === house) && (
						<p>
							{house === "Chore"
								? "Add the things that come round every week."
								: "Filters, services, renewals: the things that are easy to forget."}
						</p>
					)}
					{c.items
						.filter((x) => x.kind === "task" && x.house === house)
						.map((x) => {
							const all = c.tasks.filter((t) => t.id === x.id);
							const completed = all
								.filter(done)
								.sort((a, b) =>
									(b.completedOn || b.start).localeCompare(
										a.completedOn || a.start,
									),
								);
							const open = all
								.filter((t) => !done(t))
								.sort((a, b) => a.start.localeCompare(b.start));
							if (!open.length && x.repeat !== "Never") {
								const from = x.start > c.today ? x.start : add(c.today, 91);
								const next = expand([x], from, add(from, 1461), c.values).find(
									(t) => !done(t),
								);
								if (next) open.push(next);
							}
							return (
								<article className="lifeSection" key={x.id}>
									<div className="bar">
										<Emoji>{emoji(x.title, "🧺")}</Emoji>
										<button
											type="button"
											className="plain name"
											onClick={() => c.open(x)}
										>
											{x.title}
										</button>
										<Chip>{x.repeat === "Never" ? "Once" : x.repeat}</Chip>
										{c.values.get(x.category) && (
											<Chip tone="sage">{c.values.get(x.category)}</Chip>
										)}
									</div>
									{x.notes && <p>{x.notes}</p>}
									<small>
										Last completed ·{" "}
										{completed[0]
											? short(completed[0].completedOn || completed[0].start)
											: "Never"}{" "}
										· Next due · {open[0]?.start ? short(open[0].start) : "None"}
									</small>
									{open[0] && <Task c={c} x={open[0]} />}
									{open.length > 1 && (
										<details>
											<summary>More scheduled dates</summary>
											{open.slice(1).map((y) => (
												<Task c={c} x={y} key={key(y)} />
											))}
										</details>
									)}
									{!!completed.length && (
										<details>
											<summary>History ({completed.length})</summary>
											{completed.map((y) => (
												<div key={key(y)}>
													<small>Completed {short(y.completedOn || y.start)}</small>
													<Task c={c} x={y} />
												</div>
											))}
										</details>
									)}
								</article>
							);
						})}
				</Card>
			))}
			</div>
		</>
	);
}
