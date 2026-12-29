import { useState } from "react";
import { Plus } from "lucide-react";
import { Card, Chip, Cover, Head, Seg, monthYear } from "../ui";
import type { Context } from "../work";
import { Photo } from "./media";
import { all, make } from "./model";
export function Bucket({ c }: { c: Context }) {
	const [view, set] = useState("All"),
		[shape, layout] = useState("Gallery");
	const every = all(c, "bucket");
	const areas = all(c, "area").filter((a) =>
		every.some((x) => x.area === a.id),
	);
	const items = every
		.filter((x) =>
			view === "Completed" || view === "Archived"
				? x.status === view
				: x.status !== "Archived" && (view === "All" || x.area === view),
		)
		.sort(
			(a, b) => +(a.status === "Completed") - +(b.status === "Completed"),
		);
	return (
		<>
			<Head
				title="Bucket list"
				sub="Big dreams and small ones. Tick them off when they happen."
				right={
					<button
						type="button"
						className="primary"
						onClick={() =>
							c.edit(
								make("bucket", c.today, {
									currency: c.values.get("currency") || "INR",
								}),
							)
						}
					>
						<Plus />
						New bucket item
					</button>
				}
			/>
			<div className="toolbar">
				<Seg
					label="Filter dreams"
					options={[
						"All",
						...areas.map((a) => [a.id, a.title] as [string, string]),
						"Completed",
						"Archived",
					]}
					value={view}
					change={set}
				/>
				<Seg
					label="Layout"
					options={["Gallery", "List"]}
					value={shape}
					change={layout}
				/>
			</div>
			{!items.length && (
				<Card>
					<p>
						{every.length
							? "No items in this view."
							: "What would you love to do one day? Add the first one."}
					</p>
				</Card>
			)}
			<div className={shape === "List" ? "stack" : "grid4"}>
				{items.map((x) => {
					const area = c.docs.find((y) => y.id === x.area)?.title;
					return (
						<article
							key={x.id}
							className={`card tileCard${shape === "List" ? " flat" : ""}${x.status === "Completed" ? " faded" : ""}`}
						>
							{shape === "Gallery" && (
								<Cover c={c} id={x.cover} title={x.title} />
							)}
							<button
								type="button"
								className="plain name"
								onClick={() => c.edit(x)}
							>
								{x.title}
							</button>
							<div className="chips">
								{area && <Chip>{area}</Chip>}
								{x.priority !== "None" && x.status === "Planned" && (
									<Chip tone="sand">{x.priority}</Chip>
								)}
								{x.status === "Completed" && (
									<Chip tone="sage">
										Done {x.completed && monthYear(x.completed)}
									</Chip>
								)}
								{x.status === "Planned" && x.end && (
									<Chip line>By {monthYear(x.end)}</Chip>
								)}
								{x.cost && (
									<Chip line>
										{x.currency} {x.cost}
									</Chip>
								)}
							</div>
							{x.notes && <p className="clamp">{x.notes}</p>}
							<div className="links">
								{c.life
									.filter((t) => t.kind === "trip" && t.bucket === x.id)
									.map((t) => (
										<button
											type="button"
											className="pill"
											key={t.id}
											onClick={() => c.lifeEdit(t)}
										>
											Trip · {t.title}
										</button>
									))}
								{all(c, "goal")
									.filter((y) => y.id === x.goal)
									.map((g) => (
										<button
											type="button"
											className="pill"
											key={g.id}
											onClick={() => c.edit(g)}
										>
											Goal · {g.title}
										</button>
									))}
							</div>
							{(x.memories || x.photos.length > 0) && (
								<details>
									<summary>
										Memories · {x.photos.length}{" "}
										{x.photos.length === 1 ? "photo" : "photos"}
									</summary>
									<p>{x.memories}</p>
									{x.photos.map((id) => (
										<Photo c={c} key={id} id={id} alt={x.title} full />
									))}
								</details>
							)}
						</article>
					);
				})}
			</div>
		</>
	);
}
