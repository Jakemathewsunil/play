import { useState } from "react";
import { Plus } from "lucide-react";
import type { Context } from "../work";
import { add, dates, pretty, week } from "../product";
import { Card, Chip, Cover, Head, Seg, Track, long, monthName } from "../ui";
import {
	historyOf,
	newSkill,
	skills,
	store,
	type Skill,
} from "./model";

function Practice({ c, x }: { c: Context; x: Skill }) {
	const days = new Set(historyOf(c.values, x.id).map((t) => t.date));
	const first = add(week(c.today, c.start), -7 * 15);
	const year = [...days].filter((d) => d.startsWith(c.today.slice(0, 4)));
	const weeks = Array.from({ length: 16 }, (_, i) => add(first, i * 7));
	return (
		<>
			<div className="cardHead">
				<small>
					<b>{year.length}</b> {year.length === 1 ? "day" : "days"} this year
				</small>
				<button
					type="button"
					className="pill"
					aria-label={`${days.has(c.today) ? "Logged" : "Log"} today for ${x.title}`}
					disabled={days.has(c.today)}
					onClick={() =>
						c.run(async () => {
							await store(c, x);
						})
					}
				>
					{days.has(c.today) ? (
						"Logged today"
					) : (
						<>
							<Plus />
							Log today
						</>
					)}
				</button>
			</div>
			<div className="practice">
				{weeks.map((w, i) => (
					<small key={w} style={{ gridColumn: i + 1 }}>
						{!i || w.slice(5, 7) !== weeks[i - 1].slice(5, 7)
							? monthName(w, "short")
							: ""}
					</small>
				))}
				{dates(first, add(first, 111)).map((d, i) => (
					<i
						key={d}
						title={long(d)}
						data-on={days.has(d) || undefined}
						data-now={d === c.today || undefined}
						data-later={d > c.today || undefined}
						style={{ gridColumn: Math.floor(i / 7) + 1, gridRow: (i % 7) + 2 }}
					/>
				))}
			</div>
		</>
	);
}
export function Learning({ c, selected }: { c: Context; selected: string }) {
	const all = skills(c.values);
	const current = all.find((x) => x.id === selected);
	const [view, setView] = useState<Skill["status"]>(
		current?.status || "Active",
	);
	const [draft, set] = useState<Skill | undefined>(current);
	const [base, remember] = useState(c),
		[busy, lock] = useState(false),
		[error, fail] = useState("");
	const visible = all.filter((x) => x.status === view);
	function open(t: Skill) {
		remember(c);
		set(t);
		fail("");
	}
	if (!draft)
		return (
			<>
				<Head
					title="Learning"
					sub="What you practise and the skills you’re building - a little at a time."
					info="Log today marks a day of practice. Saving a skill counts as practice for that day too."
					right={
						<button
							type="button"
							className="primary"
							onClick={() => open(newSkill(c.today))}
						>
							<Plus />
							New skill
						</button>
					}
				/>
				<div className="toolbar">
					<Seg
						label="Skill status"
						options={[["Active", "Practising"], "Completed", "Archived"]}
						value={view}
						change={(v) => setView(v as Skill["status"])}
					/>
				</div>
				{!visible.length && (
					<Card>
						<p>
							{view === "Active"
								? "Add a skill to track your progress."
								: `No ${view.toLowerCase()} skills.`}
						</p>
					</Card>
				)}
				<div className="grid4">
					{visible.map((x) => (
						<article className="card tileCard" key={x.id}>
							<Cover c={c} title={x.title} />
							<button
								type="button"
								className="plain name"
								onClick={() => open(x)}
							>
								{x.title}
							</button>
							{x.description && <p className="clamp one">{x.description}</p>}
							<div className="chips">
								{x.category && <Chip>{x.category}</Chip>}
								{x.target && <Chip line>{x.target}</Chip>}
							</div>
							<div className="trackRow">
								<Track label={x.title} value={x.progress} />
								<span>{x.progress}%</span>
							</div>
							<Practice c={c} x={x} />
						</article>
					))}
				</div>
			</>
		);
	const x = draft;
	const patch = (v: Partial<Skill>) => set({ ...x, ...v });
	function close() {
		set(undefined);
		if (selected) location.hash = "Learning";
	}
	async function submit() {
		lock(true);
		try {
			await store({ ...base, today: c.today }, x);
			setView(x.status);
			close();
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<form
			className="card sheet"
			onSubmit={(e) => {
				e.preventDefault();
				void submit();
			}}
		>
			<h2>{base.values.has(x.id) ? "Edit skill" : "New skill"}</h2>
			<label>
				Name
				<input
					required
					maxLength={200}
					value={x.title}
					onChange={(e) => patch({ title: e.target.value })}
				/>
			</label>
			<label>
				Description
				<textarea
					aria-label="Description"
					value={x.description}
					onChange={(e) => patch({ description: e.target.value })}
				/>
			</label>
			<div className="kPair">
				<label>
					Category
					<input
						list="skillCategories"
						value={x.category}
						onChange={(e) => patch({ category: e.target.value })}
					/>
				</label>
				<datalist id="skillCategories">
					{Array.from(new Set(all.map((t) => t.category))).map((s) => (
						<option key={s} value={s} />
					))}
				</datalist>
				<label>
					Start date
					<input
						required
						type="date"
						value={x.start}
						onChange={(e) => patch({ start: e.target.value })}
					/>
				</label>
			</div>
			<label>
				Target proficiency
				<input
					value={x.target}
					onChange={(e) => patch({ target: e.target.value })}
				/>
			</label>
			<div className="kPair">
				<label>
					Progress (%)
					<input
						required
						type="number"
						min={0}
						max={100}
						value={Number.isNaN(x.progress) ? "" : x.progress}
						onChange={(e) =>
							patch({
								progress: e.target.valueAsNumber,
								...(x.status === "Completed" ? { status: "Active" } : {}),
							})
						}
					/>
				</label>
				<label>
					Status
					<select
						value={x.status}
						onChange={(e) =>
							patch({
								status: e.target.value as Skill["status"],
								...(e.target.value === "Completed" ? { progress: 100 } : {}),
							})
						}
					>
						<option>Active</option>
						<option>Completed</option>
						<option>Archived</option>
					</select>
				</label>
			</div>
			{error && <p role="alert">{error}</p>}
			<div className="bar">
				<button type="submit" className="primary" disabled={busy}>
					Save skill
				</button>
				<button type="button" disabled={busy} onClick={close}>
					Cancel
				</button>
			</div>
			{base.values.has(x.id) && (
				<>
					<h2>Progress history</h2>
					{historyOf(c.values, x.id).map(
						(t) =>
							t.record.kind === "skill" && (
								<p key={t.id}>
									{pretty(t.date)} · {t.record.progress}% · {t.record.status} ·{" "}
									{t.record.target}
								</p>
							),
					)}
				</>
			)}
		</form>
	);
}
