const Knowledge = lazy(() => import("./knowledge/pages"));
import { records, type Life } from "./life/model";
import { lifestyle } from "./navigation";
const Lifestyle = lazy(() => import("./life/pages"));
const LifeEditor = lazy(() => import("./life/editor"));
import { documents, type Doc } from "./vision/model";
import { lazy, Suspense } from "react";
const Vision = lazy(() => import("./vision/pages"));
const EditVision = lazy(() => import("./vision/edit"));
import { Home } from "./home";
import { Habits, Routines } from "./habits";
import { Card, Chip, Cover, Head, Seg, Tick, Track, short } from "./ui";
import { Planner } from "./planner";
import { useEffect, useMemo, useState } from "react";
import { GripVertical, Plus, CalendarClock, Repeat2 } from "lucide-react";
import type { Local, Row } from "./local";
import type { Objects } from "./files";
import {
	type Item,
	type Kind,
	type Values,
	readItems,
	fresh,
	change,
	expand,
	done,
	key,
	inView,
	nextOnly,
	overdue,
	add,
	anchor,
	states,
	progress,
} from "./product";
import { Editor } from "./editor";
import { type Feed, lookup } from "./google";
import { GoogleEvent } from "./google-ui";
type Props = {
	tab: string;
	rows: Row[];
	db: Local;
	objects?: Objects;
	zone: string;
	start: number;
	feeds?: Feed[];
};
export type Context = Props & {
	google: (a: string, b: string) => Item[];
	hasGoogle: boolean;
	life: Life[];
	lifeEdit: (x: Life) => void;
	docs: Doc[];
	edit: (x: Doc) => void;
	today: string;
	now: string;
	values: Values;
	items: Item[];
	tasks: Item[];
	projects: Item[];
	habits: Item[];
	categories: Row[];
	open: (x: Item) => void;
	create: (k: Kind, p?: Partial<Item>) => void;
	update: (x: Item, p: Partial<Item>) => Promise<void>;
	run: (action: () => Promise<void>) => void;
	time: (s: string) => string;
};
export function Work(props: Props) {
	const { rows, db, zone, tab } = props;
	const [item, lifeEdit] = useState<Life>();
	const [doc, edit] = useState<Doc>();
	const [draft, open] = useState<Item>();
	const [error, fail] = useState("");
	const [stamp, set] = useState(new Date());
	useEffect(() => {
		const timer = setInterval(() => set(new Date()), 30000);
		return () => clearInterval(timer);
	}, []);
	const now = stamp
			.toLocaleString("sv-SE", { timeZone: zone })
			.slice(0, 16)
			.replace(" ", "T"),
		today = now.slice(0, 10);
	const google = useMemo(
		() => lookup(props.feeds ?? [], zone),
		[props.feeds, zone],
	);
	const items = readItems(rows),
		values = new Map(
			rows.flatMap((r) => (r.value !== null ? [[r.id, r.value] as const] : [])),
		);
	const series = items.filter((x) => x.kind === "task");
	const first = series.reduce(
		(a, x) => (x.repeat !== "Never" && anchor(x) < a ? anchor(x) : a),
		today,
	);
	const tasks = expand(series, first, add(today, 90), values).sort(
		(a, b) =>
			(a.start || a.due || "z").localeCompare(b.start || b.due || "z") ||
			a.time.localeCompare(b.time),
	);
	const run = (action: () => Promise<void>) => {
		fail("");
		void action().catch((e) =>
			fail(e.message || "Could not save. Check device storage."),
		);
	};
	async function update(x: Item, p: Partial<Item>) {
		const next = {
			...x,
			...p,
			...(p.status !== undefined && (x.kind === "task" || x.kind === "project")
				? {
						completedOn: p.status === "Completed" ? x.completedOn || today : "",
					}
				: {}),
			updated: new Date().toISOString(),
		};
		const [id, value] = x.occurrence
			? change(next, x, values)
			: [x.id, JSON.stringify(next)];
		if (new Blob([JSON.stringify(value)]).size > 250000)
			throw Error("Shorten this record before saving.");
		await db.transaction("rw", db.rows, db.queue, async () => {
			if (
				(await db.rows.get(id))?.value !== values.get(id) ||
				(x.occurrence && (await db.rows.get(x.id))?.value !== values.get(x.id))
			)
				throw Error("This record changed. Reopen it before editing.");
			await db.save(id, value);
		});
	}
	const c: Context = {
		...props,
		google,
		hasGoogle: !!props.feeds?.length,
		life: records(values),
		lifeEdit,
		docs: documents(values),
		edit,
		today,
		now,
		items,
		values,
		tasks,
		open,
		run,
		update,
		create: (k, p) => open({ ...fresh(k, today), ...p }),
		categories: rows.filter((r) => r.value && r.id.startsWith("category/")),
		projects: items.filter((x) => x.kind === "project"),
		habits: items.filter((x) => x.kind === "habit"),
		time: (s) =>
			!s || values.get("clock") !== "12"
				? s
				: (Number(s.slice(0, 2)) % 12 || 12) +
					s.slice(2) +
					(s < "12" ? " am" : " pm"),
	};
	return (
		<div className="work">
			{error && <p role="alert">{error}</p>}
			{tab === "Planner" && <Planner c={c} />}
			{tab === "Habits" && <Habits c={c} />}
			{tab === "Routines" && <Routines c={c} />}
			{tab === "Home" && <Home c={c} />}
			{tab === "Tasks" && <Tasks c={c} />}
			{tab === "Projects" && <Projects c={c} />}
			<Suspense fallback={<p>Opening…</p>}>
				{item && (
					<LifeEditor
						key={item.id}
						c={c}
						initial={item}
						close={() => lifeEdit(undefined)}
					/>
				)}
				{tab === "Learning" ? (
					<Knowledge c={c} />
				) : lifestyle.includes(tab) ? (
					<Lifestyle c={c} />
				) : (
					![
						"Home",
						"Planner",
						"Tasks",
						"Projects",
						"Habits",
						"Routines",
					].includes(tab) && (
						<Vision c={c} />
					)
				)}
				{doc && (
					<EditVision
						key={doc.id}
						c={c}
						initial={doc}
						close={() => edit(undefined)}
					/>
				)}
			</Suspense>
			{draft?.google ? (
				<GoogleEvent
					key={draft.id}
					x={draft}
					time={c.time}
					close={() => open(undefined)}
				/>
			) : draft && (
				<Editor
					key={key(draft)}
					c={c}
					base={draft}
					close={() => open(undefined)}
				/>
			)}
		</div>
	);
}
export function New({
	c,
	kind,
	p,
}: {
	c: Context;
	kind: Kind;
	p?: Partial<Item>;
}) {
	return (
		<button type="button" className="primary" onClick={() => c.create(kind, p)}>
			<Plus />
			New {kind}
		</button>
	);
}
export function Task({
	x,
	c,
	board = false,
}: {
	x: Item;
	c: Context;
	board?: boolean;
}) {
	const checked = done(x);
	const late = overdue(x, c.now);
	const category = c.values.get(x.category);
	const project = c.projects.find((y) => y.id === x.project)?.title;
	const when = x.start && `${short(x.start)} ${c.time(x.time)}`.trim();
	return (
		<fieldset
			className="entry"
			draggable
			onDragStart={(e) => e.dataTransfer.setData("text/plain", key(x))}
		>
			<Tick
				on={checked}
				label={(checked ? "Reopen " : "Complete ") + x.title}
				toggle={() =>
					c.run(() => c.update(x, { status: checked ? states[0] : states[2] }))
				}
			/>
			<button
				type="button"
				className="plain subject"
				onClick={() => c.open(x)}
			>
				<span className={checked ? "checked" : ""}>{x.title}</span>
				{x.house && <Chip>{x.house}</Chip>}
				{category && <Chip tone="sage">{category}</Chip>}
				{project && <Chip>{project}</Chip>}
				{x.priority !== "None" && !checked && (
					<Chip
						tone={
							x.priority === "Urgent" || x.priority === "High" ? "rose" : "sand"
						}
					>
						{x.priority}
					</Chip>
				)}
				{x.status === "In progress" && <Chip tone="butter">In progress</Chip>}
				<small>
					{[
						when,
						x.due && `Due ${short(x.due)}`,
						x.tags,
						x.steps.length > 0 &&
							`${x.steps.filter((s) => s.done).length}/${x.steps.length} steps`,
					]
						.filter(Boolean)
						.join(" · ")}
					{x.occurrence && <Repeat2 aria-label="Repeats" />}
				</small>
				{late && <Chip tone="sand">Overdue</Chip>}
				{!checked && x.remind && x.remind <= c.now && (
					<small className="accent">
						<CalendarClock />
						Reminder · {x.remind.replace("T", " ")}
					</small>
				)}
			</button>
			{board && (
				<select
					aria-label={`Status of ${x.title}`}
					value={x.status}
					onChange={(e) => c.run(() => c.update(x, { status: e.target.value }))}
				>
					{states.map((s) => (
						<option key={s}>{s}</option>
					))}
				</select>
			)}
			<span className="handle" title="Drag task">
				<GripVertical />
			</span>
		</fieldset>
	);
}
export function List({ c, list }: { c: Context; list: Item[] }) {
	const [limit, more] = useState(40);
	return (
		<>
			{!list.length && <p>No tasks here.</p>}
			{list.slice(0, limit).map((x) => (
				<Task key={key(x)} x={x} c={c} />
			))}
			{list.length > limit && (
				<button type="button" onClick={() => more(limit + 40)}>
					Show more
				</button>
			)}
		</>
	);
}
function Tasks({ c }: { c: Context }) {
	const [view, set] = useState("Open"),
		[project, pick] = useState(""),
		[category, filter] = useState("");
	const matching = c.tasks.filter(
		(x) =>
			inView(x, view, c.now) &&
			(!project || x.project === project) &&
			(!category || x.category === category),
	);
	const list = ["Open", "Upcoming", "Overdue", "All"].includes(view)
		? nextOnly(matching, c.today, view === "All")
		: matching;
	return (
		<>
			<Head
				title="Tasks"
				sub="Everything on your list, big and small."
				info="Inbox holds unscheduled tasks. A task is overdue once its start time plus estimate has passed, or its deadline. With no start time, it is overdue the next day. A repeating task shows once, on its current or next date. Open Series to edit the entire pattern."
				right={<New kind="task" c={c} />}
			/>
			<div className="toolbar">
				<Seg
					label="Task views"
					options={[
						"Open",
						"Inbox",
						"Today",
						"Upcoming",
						"Overdue",
						"All",
						"Completed",
						"Series",
					]}
					value={view}
					change={set}
				/>
				<div className="bar">
					<select
						aria-label="Filter project"
						value={project}
						onChange={(e) => pick(e.target.value)}
					>
						<option value="">All projects</option>
						{c.projects.map((x) => (
							<option key={x.id} value={x.id}>
								{x.title}
							</option>
						))}
					</select>
					<select
						aria-label="Filter category"
						value={category}
						onChange={(e) => filter(e.target.value)}
					>
						<option value="">All categories</option>
						{c.categories.map((x) => (
							<option key={x.id} value={x.id}>
								{x.value}
							</option>
						))}
					</select>
				</div>
			</div>
			<Card
				title={view === "Series" ? "Repeating tasks" : view}
				right={view !== "Series" && <small>{list.length}</small>}
			>
				{view === "Series" ? (
					c.items
						.filter((x) => x.kind === "task" && x.repeat !== "Never")
						.map((x) => (
							<button
								type="button"
								className="plain line"
								key={x.id}
								onClick={() => c.open(x)}
							>
								{x.title}
								<span>{x.repeat}</span>
							</button>
						))
				) : (
					<List key={view} c={c} list={list} />
				)}
			</Card>
		</>
	);
}
function Projects({ c }: { c: Context }) {
	const [id, choose] = useState(""),
		[view, set] = useState("Overview");
	const x = c.projects.find((p) => p.id === id);
	if (!x)
		return (
			<>
				<Head
					title="Projects"
					sub="The bigger things, one step at a time."
					right={<New c={c} kind="project" />}
				/>
				{!c.projects.length && (
					<Card>
						<p>Create a project to group tasks and track milestones.</p>
					</Card>
				)}
				<div className="grid4">
					{c.projects.map((p) => {
						const list = c.tasks.filter((t) => t.project === p.id),
							next = list.find((t) => !done(t));
						return (
							<article className="card tileCard" key={p.id}>
								<Cover c={c} title={p.title} />
								<button
									type="button"
									className="plain name stretch"
									onClick={() => choose(p.id)}
								>
									{p.title}
								</button>
								<div className="chips">
									<Chip tone={p.status === "Completed" ? "sage" : "sky"}>
										{p.status}
									</Chip>
									{p.end && <Chip line>By {short(p.end)}</Chip>}
								</div>
								{p.notes && <p className="clamp">{p.notes}</p>}
								<div className="trackRow">
									<Track label={p.title} value={progress(list)} />
									<span>{progress(list)}%</span>
								</div>
								<small>
									{list.filter(done).length} of {list.length} tasks done
								</small>
								{next && (
									<div className="nextStep">
										<small>Next step</small>
										<p>{next.title}</p>
									</div>
								)}
							</article>
						);
					})}
				</div>
			</>
		);
	const list = c.tasks.filter((t) => t.project === x.id);
	return (
		<>
			<Head
				title={x.title}
				sub={
					<>
						{x.status} · {list.filter(done).length} of {list.length} tasks ·{" "}
						{progress(list)}%
					</>
				}
				info="Repeats count through the next 90 days."
				right={
					<div className="bar">
						<button type="button" onClick={() => choose("")}>
							All projects
						</button>
						<button type="button" onClick={() => c.open(x)}>
							Edit project
						</button>
						<New c={c} kind="task" p={{ project: x.id }} />
					</div>
				}
			/>
			<div className="toolbar">
				<Seg
					label="Project views"
					options={["Overview", "List", "Board"]}
					value={view}
					change={set}
				/>
				<div className="trackRow wideTrack">
					<Track label="Task completion" value={progress(list)} />
				</div>
			</div>
			{view === "Overview" ? (
				<div className="grid2">
					<Card title="About">
						<div className="chips">
							{c.values.get(x.category) && (
								<Chip tone="sage">{c.values.get(x.category)}</Chip>
							)}
							{x.start && <Chip>From {short(x.start)}</Chip>}
							{x.end && <Chip>By {short(x.end)}</Chip>}
						</div>
						<p>{x.notes || "Edit the project to describe it."}</p>
					</Card>
					<Card
						title={`Milestones · ${x.steps.filter((y) => y.done).length}/${x.steps.length}`}
					>
						{!x.steps.length && <p>Edit the project to add milestones.</p>}
						{x.steps.map((s) => (
							<div className="soft" key={s.id}>
								<Tick
									on={s.done}
									label={s.title}
									toggle={() =>
										c.run(() =>
											c.update(x, {
												steps: x.steps.map((y) =>
													y === s ? { ...s, done: !s.done } : y,
												),
											}),
										)
									}
								/>
								<span className={s.done ? "checked" : ""}>{s.title}</span>
								{s.date && <small>{short(s.date)}</small>}
							</div>
						))}
					</Card>
				</div>
			) : view === "List" ? (
				<Card title="Tasks">
					<List c={c} list={list} />
				</Card>
			) : (
				<div className="board">
					{states.map((s) => (
						<section
							className="card"
							aria-label={s}
							key={s}
							onDragOver={(e) => e.preventDefault()}
							onDrop={(e) => {
								e.preventDefault();
								const t = list.find(
									(y) => key(y) === e.dataTransfer.getData("text/plain"),
								);
								if (t) c.run(() => c.update(t, { status: s }));
							}}
						>
							<h2 className="cap">
								{s} · {list.filter((t) => t.status === s).length}
							</h2>
							{list
								.filter((t) => t.status === s)
								.map((t) => (
									<Task key={key(t)} c={c} x={t} board />
								))}
						</section>
					))}
				</div>
			)}
		</>
	);
}
