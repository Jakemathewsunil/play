import { useId, useState } from "react";
import { ArrowUp, ArrowDown } from "lucide-react";
import type { Context } from "../work";
import { month, add, pretty } from "../product";
import { Card, Emoji, Head, Stepper, emoji, long } from "../ui";
import { all, type Doc, make, persist, ratings } from "./model";
// Classic wheel colours, clockwise from the top.
const wheelColors = [
	"#fb8c8a",
	"#fbb98a",
	"#fbeea2",
	"#b5e6a2",
	"#a5e0d3",
	"#b3c3f7",
	"#c2aee6",
	"#fba6cb",
];
const hue = (i: number, n: number) =>
	n > 8
		? `hsl(${Math.round((i * 360) / n)} 75% 80%)`
		: wheelColors[Math.floor((i * 8) / n)];
const suggested = [
	"Health",
	"Career",
	"Finance",
	"Relationships",
	"Family",
	"Development",
	"Recreation",
	"Home",
	"Education",
	"Well-being",
	"Travel",
	"Purpose",
];
const moods: [string, string, number][] = [
	["Hard", "🙁", 2],
	["Meh", "😐", 4],
	["Okay", "🙂", 6],
	["Good", "😊", 8],
	["Great", "😄", 10],
];
const weights: [string, number][] = [
	["A little", 3],
	["Quite a bit", 6],
	["A lot", 9],
];
export const mood = (n: number) =>
	moods[Math.min(4, Math.max(0, Math.ceil(n / 2) - 1))][0];
const weight = (n: number) => weights[n <= 4 ? 0 : n <= 7 ? 1 : 2][0];
export const lifeAreas = (c: Context) =>
	all(c, "area")
		.filter((x) => !x.archived)
		.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
// The wheel itself with a panel to rate one area. Shown here and on Your year.
export function LifeWheel({ c, d = c.today }: { c: Context; d?: string }) {
	const areas = lifeAreas(c);
	const [id, pick] = useState("");
	const uid = useId().replace(/\W/g, "");
	const index = Math.max(
			0,
			areas.findIndex((x) => x.id === id),
		),
		area = areas[index];
	const history = all(c, "rating").sort((a, b) => a.date.localeCompare(b.date));
	const now = ratings(history, add(month(d, 1), -1));
	const date =
		d.slice(0, 7) === c.today.slice(0, 7) ? c.today : add(month(d, 1), -1);
	if (!area)
		return (
			<p>
				Add life areas on the Life wheel page to see how balanced things feel.
			</p>
		);
	const rating = now.get(area.id);
	function rate(p: Partial<Doc<"rating">>) {
		const same = history.find((r) => r.area === area.id && r.date === date);
		c.run(() =>
			persist(
				c,
				same
					? { ...same, ...p }
					: make("rating", c.today, {
							title: area.title,
							area: area.id,
							date,
							score: rating?.score ?? 6,
							importance: rating?.importance ?? 6,
							goal: rating?.goal ?? "",
							...p,
						}),
			),
		);
	}
	const n = areas.length,
		step = (2 * Math.PI) / n,
		hub = 30,
		ring = 13,
		edge = hub + ring * 10,
		rim = 194;
	const at = (angle: number, r: number) =>
		`${(200 + Math.sin(angle) * r).toFixed(2)} ${(200 - Math.cos(angle) * r).toFixed(2)}`;
	function wedge(i: number, inner: number, outer: number) {
		const from = i * step,
			to = (i + 1) * step - (n === 1 ? 0.001 : 0),
			big = to - from > Math.PI ? 1 : 0;
		return `M${at(from, outer)}A${outer} ${outer} 0 ${big} 1 ${at(to, outer)}L${at(to, inner)}A${inner} ${inner} 0 ${big} 0 ${at(from, inner)}Z`;
	}
	// Names follow the rim, turned over in the lower half so they stay readable.
	function name(i: number, title: string) {
		const flip = Math.cos((i + 0.5) * step) < -0.01,
			r = flip ? 181 : 173,
			pad = Math.min(0.06, step / 20),
			from = i * step + pad,
			to = (i + 1) * step - pad,
			big = to - from > Math.PI ? 1 : 0,
			room = (to - from) * r;
		const most = Math.max(3, Math.floor(room / 5.6)),
			text = title.length > most ? `${title.slice(0, most - 1)}…` : title;
		return {
			text: text.toUpperCase(),
			size: Math.min(12, room / (text.length * 0.78)),
			path: flip
				? `M${at(to, r)}A${r} ${r} 0 ${big} 0 ${at(from, r)}`
				: `M${at(from, r)}A${r} ${r} 0 ${big} 1 ${at(to, r)}`,
		};
	}
	return (
		<div className="wheel">
			<div>
				<svg
					className="radar"
					viewBox="0 0 400 400"
					role="img"
					aria-label={`Wheel of life. ${areas
						.map((x) => {
							const r = now.get(x.id);
							return `${x.title}: ${r ? `${r.score} out of 10` : "not rated"}`;
						})
						.join(", ")}`}
				>
					<circle cx="200" cy="200" r={edge} className="wheelBack" />
					{areas.map((x, i) => {
						const r = now.get(x.id),
							label = name(i, x.title);
						return (
							// biome-ignore lint/a11y/noStaticElementInteractions: arrows in the panel do the same
							<g
								key={x.id}
								className="slice"
								data-on={x === area || undefined}
								onClick={() => pick(x.id)}
							>
								<path className="hit" d={wedge(i, hub, edge)} />
								{r && r.score > 0 && (
									<path
										d={wedge(i, hub, hub + r.score * ring)}
										fill={hue(i, n)}
									/>
								)}
								<path
									className="rim"
									d={wedge(i, edge, rim)}
									fill={hue(i, n)}
								/>
								<path id={`${uid}${i}`} d={label.path} fill="none" />
								<text fontSize={label.size}>
									<textPath href={`#${uid}${i}`} startOffset="50%">
										{label.text}
									</textPath>
								</text>
							</g>
						);
					})}
					<g className="wheelLines">
						{Array.from({ length: 9 }, (_, i) => hub + (i + 1) * ring).map(
							(r) => (
								<circle key={r} cx="200" cy="200" r={r} />
							),
						)}
						<g className="strong">
							<circle cx="200" cy="200" r={edge} />
							<circle cx="200" cy="200" r={rim} />
							{n > 1 &&
								areas.map((x, i) => (
									<path
										key={x.id}
										d={`M${at(i * step, hub)}L${at(i * step, rim)}`}
									/>
								))}
						</g>
						<path className="chosen" d={wedge(index, edge, rim)} />
					</g>
					<circle cx="200" cy="200" r={hub} className="hub" />
					<text className="hubText" x="200" y="198">
						WHEEL
					</text>
					<text className="hubText" x="200" y="210">
						OF LIFE
					</text>
				</svg>
				<p className="legend">
					The more colour, the better it feels. Tap a part to rate it.
				</p>
			</div>
			<div className="well">
				<Stepper
					label=""
					names={["Previous area", "Next area"]}
					prev={() => pick(areas.at(index - 1)?.id || "")}
					next={() => pick(areas[(index + 1) % areas.length].id)}
				/>
				<h3 className="serif">
					<span aria-hidden="true">{emoji(area.title)}</span> {area.title}
				</h3>
				{area.notes && <p>{area.notes}</p>}
				<b>How is it right now?</b>
				<div className="moods">
					{moods.map(([name, face, n]) => (
						<button
							type="button"
							key={name}
							aria-pressed={!!rating && mood(rating.score) === name}
							onClick={() => rate({ score: n })}
						>
							<span aria-hidden="true">{face}</span>
							{name}
						</button>
					))}
				</div>
				<b>How much does it matter this year?</b>
				<div className="moods three">
					{weights.map(([name, n]) => (
						<button
							type="button"
							key={name}
							aria-pressed={!!rating && weight(rating.importance) === name}
							onClick={() => rate({ importance: n })}
						>
							{name}
						</button>
					))}
				</div>
				<label className="paper">
					<b>What isn’t working?</b>
					<textarea
						key={area.id + (rating?.id || "")}
						rows={3}
						maxLength={5000}
						placeholder="Write it here"
						defaultValue={rating?.notes || ""}
						onBlur={(e) => {
							if (e.target.value !== (rating?.notes || ""))
								rate({ notes: e.target.value });
						}}
					/>
				</label>
				{rating && (
					<small>
						{rating.score}/10 now, {rating.importance}/10 importance ·{" "}
						{long(rating.date)}
						{rating.importance >= 8 && rating.score <= 4 && (
							<span className="accent"> · High importance, low satisfaction</span>
						)}
					</small>
				)}
			</div>
		</div>
	);
}
export function Wheel({ c }: { c: Context }) {
	const [manage, show] = useState(false),
		[d, set] = useState(c.today),
		[prev, compare] = useState(month(c.today, -1));
	const areas = all(c, "area").sort(
			(a, b) => a.rank - b.rank || a.title.localeCompare(b.title),
		),
		active = areas.filter((x) => !x.archived);
	const history = all(c, "rating").sort((a, b) => a.date.localeCompare(b.date));
	const now = ratings(history, add(month(d, 1), -1)),
		before = ratings(history, add(month(prev, 1), -1));
	function move(i: number, n: number) {
		const list = [...areas];
		list.splice(i + n, 0, ...list.splice(i, 1));
		c.run(() =>
			c.db.transaction("rw", c.db.rows, c.db.queue, async () => {
				for (const [j, x] of list.entries())
					if (x.rank !== j) await persist(c, { ...x, rank: j });
			}),
		);
	}
	return (
		<>
			<Head
				title="Life wheel"
				sub="How each part of life feels right now."
				info="Ratings are kept by date, so you can compare one month with another."
				right={
					<div className="bar">
						{areas.length > 0 && (
							<button
								type="button"
								aria-pressed={manage}
								onClick={() => show(!manage)}
							>
								Manage categories
							</button>
						)}
						<button
							type="button"
							className="primary"
							onClick={() =>
								c.edit(make("area", c.today, { rank: areas.length }))
							}
						>
							New category
						</button>
					</div>
				}
			/>
			{(manage || !active.length) && (
				<Card title="Life areas">
					<p>
						Choose suggested areas or name your own. Archive an area to keep its
						past ratings.
					</p>
					<div className="bar">
						{suggested
							.filter((s) => !areas.some((x) => x.title === s))
							.map((s) => (
								<button
									type="button"
									key={s}
									onClick={() =>
										c.run(() =>
											persist(
												c,
												make("area", c.today, { title: s, rank: areas.length }),
											),
										)
									}
								>
									+ {s}
								</button>
							))}
					</div>
					{areas.map((x, i) => (
						<div key={x.id} className="entry">
							<button
								type="button"
								className="plain subject"
								onClick={() => c.edit(x)}
							>
								{x.title}
							</button>
							<button
								type="button"
								disabled={!i}
								aria-label={`Move ${x.title} up`}
								onClick={() => move(i, -1)}
							>
								<ArrowUp />
							</button>
							<button
								type="button"
								disabled={i === areas.length - 1}
								aria-label={`Move ${x.title} down`}
								onClick={() => move(i, 1)}
							>
								<ArrowDown />
							</button>
							<button
								type="button"
								onClick={() =>
									c.run(() => persist(c, { ...x, archived: !x.archived }))
								}
							>
								{x.archived ? "Restore" : "Archive"}
							</button>
						</div>
					))}
				</Card>
			)}
			{!!active.length && (
				<>
					<Card title="Life wheel">
						<LifeWheel c={c} d={d} />
					</Card>
					<Card title="Month by month">
					<div className="pair">
						<label>
							Month
							<input
								type="month"
								value={d.slice(0, 7)}
								onChange={(e) => {
									if (e.target.value) set(`${e.target.value}-01`);
								}}
							/>
						</label>
						<label>
							Compare with
							<input
								type="month"
								value={prev.slice(0, 7)}
								onChange={(e) => {
									if (e.target.value) compare(`${e.target.value}-01`);
								}}
							/>
						</label>
					</div>
					<small>
						Latest ratings through each month’s end. A dash means no rating yet.
					</small>
					<div className="cols2">
							{active.map((x) => {
								const r = now.get(x.id),
									old = before.get(x.id),
									diff = r && old ? r.score - old.score : null;
								const series = history.filter((y) => y.area === x.id);
								const date =
									d.slice(0, 7) === c.today.slice(0, 7)
										? c.today
										: add(month(d, 1), -1);
								return (
									<article className="areaRow" key={x.id}>
										<div className="bar">
											<Emoji>{emoji(x.title)}</Emoji>
											<h3>{x.title}</h3>
											<button
												type="button"
												disabled={date > c.today}
												aria-label={`Rate ${x.title}`}
												onClick={() =>
													c.edit(
														series.find((y) => y.date === date) ??
															make("rating", c.today, {
																title: x.title,
																area: x.id,
																date,
															}),
													)
												}
											>
												Rate
											</button>
										</div>
										<span>
											Satisfaction {r?.score ?? "—"} · Importance{" "}
											{r?.importance ?? "—"}
										</span>
										<small>
											Change in satisfaction{" "}
											{diff === null ? "—" : diff > 0 ? `+${diff}` : diff}
										</small>
										{r && r.importance >= 8 && r.score <= 4 && (
											<small className="accent">
												High importance, low satisfaction
											</small>
										)}
										<div className="bars">
											{series.slice(-12).map((y) => (
												<button
													type="button"
													className="plain"
													key={y.id}
													aria-label={`${x.title} ${y.date} score ${y.score}`}
													title={`${y.date} · ${y.score}`}
													style={{ height: 5 * y.score + 4 }}
													onClick={() => c.edit(y)}
												/>
											))}
										</div>
										{all(c, "goal")
											.filter((g) => g.area === x.id || g.id === r?.goal)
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
									</article>
								);
							})}
					</div>
					</Card>
				</>
			)}
			<Card title="Assessment history">
			{!history.length && <p>No ratings yet.</p>}
			{history.reverse().map((x) => (
				<button
					type="button"
					key={x.id}
					className="plain line"
					onClick={() => c.edit(x)}
				>
					{areas.find((a) => a.id === x.area)?.title || x.title} · {pretty(x.date)} ·{" "}
					{x.score}/10<span>{x.notes}</span>
				</button>
			))}
			</Card>
		</>
	);
}
