import { useState } from "react";
import type { Context } from "../work";
import { Photo } from "../vision/media";
import { ArrowDownUp, Plus } from "lucide-react";
import { Card, Chip, Cover, Head, long, short } from "../ui";
import { create, names, rows, save } from "./model";
import { PeopleCSV } from "./people-csv";
import { findPeople } from "./people-data";
export function People({ c }: { c: Context }) {
	const [csv, showCSV] = useState(false),
		[search, find] = useState("");
	const people = rows(c, "person"),
		found = findPeople(people, c.life, search);
	return (
		<>
			<Head
				title="People"
				sub="The ones who matter, and the little things to remember."
				right={
					<div className="bar">
						<button type="button" onClick={() => showCSV(true)}>
							<ArrowDownUp />
							CSV import and export
						</button>
						<button
							type="button"
							className="primary"
							onClick={() => {
								// Otherwise the new card could be hidden by the search.
								find("");
								create(c, "person");
							}}
						>
							<Plus />
							New person
						</button>
					</div>
				}
			/>
			{csv && <PeopleCSV c={c} close={() => showCSV(false)} />}
			{people.length > 0 && (
				<input
					type="search"
					className="peopleSearch"
					aria-label="Search people"
					placeholder="Search people"
					value={search}
					onChange={(e) => find(e.target.value)}
				/>
			)}
			<p className="peopleFound" role="status">
				{search.trim() &&
					(found.length
						? `${found.length} of ${people.length} people`
						: `No one matches “${search.trim()}”.`)}
			</p>
			{!people.length && (
				<Card>
					<p>Add someone to keep birthdays, gift ideas and catch-ups together.</p>
				</Card>
			)}
			<div className="grid3">
			{found
				.sort((a, b) => a.title.localeCompare(b.title))
				.map((p) => {
					const children = c.life
						.filter((x) => x.person === p.id)
						.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
					const last = children.find(
						(x) =>
							x.date <= c.today &&
							(x.kind === "contact" ||
								(x.kind === "meetup" && x.status === "Completed")),
					);
					return (
						<article className="card tileCard person" key={p.id}>
							<Cover c={c} id={p.image} title={p.title} icon={p.title.slice(0, 1).toUpperCase()} />
							<button
								type="button"
								className="plain name"
								onClick={() => c.lifeEdit(p)}
							>
								{p.title}
							</button>
							<div className="chips">
								{p.category && <Chip>{p.category}</Chip>}
								{p.birthday && <Chip tone="blush">🎂 {long(p.birthday)}</Chip>}
								{p.anniversary && (
									<Chip tone="lilac">Anniversary · {long(p.anniversary)}</Chip>
								)}
							</div>
							{(p.phone || p.email || p.address) && (
								<p>{[p.phone, p.email, p.address].filter(Boolean).join(" · ")}</p>
							)}
							{p.notes && <p>{p.notes}</p>}
							{p.preferences && <p>Preferences · {p.preferences}</p>}
							<small>
								Last contact · {last ? short(last.date) : "None"}
								{p.next && ` · Next contact · ${short(p.next)}`}
							</small>
							<div className="bar">
								{(["contact", "meetup", "gift", "memory"] as const).map(
									(kind) => (
										<button
											type="button"
											className="pill"
											key={kind}
											onClick={() => create(c, kind, { person: p.id })}
										>
											Add {names[kind]}
										</button>
									),
								)}
							</div>
							{children.map((x) => {
								const event = c.items.find((y) => y.id === x.event);
								return (
									<section key={x.id}>
										<div className="entry">
											<button
												type="button"
												className="plain subject"
												onClick={() => c.lifeEdit(x)}
											>
												{x.title}
												<small>
													{[
														names[x.kind],
														x.date && short(x.date),
														x.time && c.time(x.time),
														x.channel,
														x.location,
														x.cost && `${x.currency} ${x.cost}`,
														x.status,
														x.notes,
													]
														.filter(Boolean)
														.join(" · ")}
												</small>
											</button>
											{x.kind === "gift" && (
												<>
													<button
														type="button"
														aria-pressed={x.status === "Purchased"}
														onClick={() =>
															c.run(() =>
																save(c, {
																	...x,
																	status:
																		x.status === "Purchased"
																			? "Idea"
																			: "Purchased",
																}),
															)
														}
													>
														{x.status === "Purchased"
															? "Undo purchase"
															: "Mark purchased"}
													</button>
													{/^https?:\/\//i.test(x.url) && (
														<a href={x.url} target="_blank" rel="noreferrer">
															Gift link
														</a>
													)}
												</>
											)}
											{event && (
												<button type="button" onClick={() => c.open(event)}>
													Event · {event.title}
												</button>
											)}
										</div>
										{x.photos?.length > 0 && (
											<div className="gallery">
												{x.photos.map((id) => (
													<Photo key={id} id={id} c={c} alt={x.title} full />
												))}
											</div>
										)}
									</section>
								);
							})}
						</article>
					);
				})}
			</div>
		</>
	);
}
