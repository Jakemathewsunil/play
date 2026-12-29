import { useState } from "react";
import type { Context } from "../work";
import { Plus } from "lucide-react";
import { add, diff, pretty } from "../product";
import {
	Card,
	Chip,
	Cover,
	Head,
	Pick,
	Stepper,
	Tick,
	Track,
	span,
} from "../ui";
import { make, batch, rows, save, create, type Life } from "./model";
export function Travel({ c }: { c: Context }) {
	const trips = rows(c, "trip").sort((a, b) => b.date.localeCompare(a.date));
	return (
		<>
			<Head
				title="Travel"
				sub="Trips to look forward to, planned a day at a time."
				right={
					<button
						type="button"
						className="primary"
						onClick={() => create(c, "trip")}
					>
						<Plus />
						New trip
					</button>
				}
			/>
			{!trips.length && (
				<Card>
					<p>Add a trip to plan its days and packing list.</p>
				</Card>
			)}
			{trips.map((t) => (
				<Journey key={t.id} c={c} t={t} trips={trips} />
			))}
		</>
	);
}
function Journey({ c, t, trips }: { c: Context; t: Life; trips: Life[] }) {
	const [day, pick] = useState(t.date);
	const d = day < t.date || day > t.end ? t.date : day;
	const activities = rows(c, "activity")
		.filter((x) => x.trip === t.id)
		.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
	const items = rows(c, "pack")
		.filter((x) => x.trip === t.id)
		.sort((a, b) => a.category.localeCompare(b.category));
	const linked = c.docs.find((x) => x.id === t.bucket);
	return (
		<article className="card trip">
			<div>
				<Cover c={c} id={t.image} title={t.destination} icon="✈️" />
				<button
					type="button"
					className="plain name serif"
					onClick={() => c.lifeEdit(t)}
				>
					{t.title}
				</button>
				<p>
					{t.destination} · {span(t.date, t.end)}
				</p>
				<div className="chips">
					<Chip tone={t.status === "Completed" ? "sage" : "sky"}>
						{t.status}
					</Chip>
					{t.date > c.today && t.status === "Planned" && (
						<Chip tone="sand">
							In {diff(t.date, c.today)}{" "}
							{diff(t.date, c.today) === 1 ? "day" : "days"}
						</Chip>
					)}
				</div>
				{t.notes && <p>{t.notes}</p>}
				{linked && (
					<button type="button" className="pill" onClick={() => c.edit(linked)}>
						Bucket list · {linked.title}
					</button>
				)}
			</div>
			<div>
				<div className="cardHead">
					<h2 className="cap">Itinerary</h2>
					<button
						type="button"
						onClick={() => create(c, "activity", { trip: t.id, date: d })}
					>
						<Plus />
						Add activity
					</button>
				</div>
				<Stepper
					label={pretty(d)}
					prev={() => pick(d > t.date ? add(d, -1) : d)}
					next={() => pick(add(d, 1))}
					stop={d >= t.end}
					names={["Previous day", "Next day"]}
				>
					<Pick label="Trip day" type="date" value={d} change={pick} />
				</Stepper>
				{Array.from(new Set([d, ...activities.map((x) => x.date)]))
					.sort()
					.map((date) => (
						<div className="tripDay" key={date}>
							<h3>{pretty(date)}</h3>
							{!activities.some((x) => x.date === date) && (
								<small>Nothing planned yet</small>
							)}
							{activities
								.filter((x) => x.date === date)
								.map((x) => (
									<div key={x.id} className="soft">
										<Tick
											on={x.status === "Completed"}
											label={`${x.status === "Completed" ? "Reopen" : "Complete"} ${x.title}`}
											toggle={() =>
												c.run(() =>
													save(c, {
														...x,
														status:
															x.status === "Completed"
																? "Planned"
																: "Completed",
													}),
												)
											}
										/>
										<button
											type="button"
											className="plain subject"
											onClick={() => c.lifeEdit(x)}
										>
											{x.title}
											<small>
												{[c.time(x.time), x.location, x.notes]
													.filter(Boolean)
													.join(" · ")}
											</small>
										</button>
									</div>
								))}
						</div>
					))}
			</div>
			<div>
			<div className="cardHead">
				<h2 className="cap">
					Packing · {items.filter((x) => x.status === "Packed").length}/
					{items.length}
				</h2>
				<Track
					label={`Packed for ${t.title}`}
					value={items.filter((x) => x.status === "Packed").length}
					max={items.length}
				/>
			</div>
			<div className="bar">
				<button type="button" onClick={() => create(c, "pack", { trip: t.id })}>
					Add packing item
				</button>
				{trips
					.filter(
						(y) =>
							y.id !== t.id && rows(c, "pack").some((x) => x.trip === y.id),
					)
					.map((y) => (
						<button
							type="button"
							key={y.id}
							onClick={() =>
								c.run(() =>
									batch(
										c,
										rows(c, "pack")
											.filter(
												(x) =>
													x.trip === y.id &&
													!items.some(
														(z) =>
															z.title === x.title && z.category === x.category,
													),
											)
											.map(({ title, notes, quantity, category }) =>
												make("pack", c.today, {
													title,
													notes,
													quantity,
													category,
													trip: t.id,
												}),
											),
									),
								)
							}
						>
							Copy packing list from {y.title}
						</button>
					))}
			</div>
				{items.map((x) => (
					<div className="soft" key={x.id}>
						<Tick
							on={x.status === "Packed"}
							label={`${x.status === "Packed" ? "Unpack" : "Pack"} ${x.title}`}
							toggle={() =>
								c.run(() =>
									save(c, {
										...x,
										status: x.status === "Packed" ? "Unpacked" : "Packed",
									}),
								)
							}
						/>
						<button
							type="button"
							className="plain subject"
							onClick={() => c.lifeEdit(x)}
						>
							<span className={x.status === "Packed" ? "checked" : ""}>
								{x.title}
								{+x.quantity > 1 && ` × ${x.quantity}`}
							</span>
							{x.category && <small>{x.category}</small>}
						</button>
					</div>
				))}
			</div>
		</article>
	);
}
