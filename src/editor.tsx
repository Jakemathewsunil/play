import { all } from "./vision/model";
import { useState, useEffect, useRef } from "react";
import {
	type Item,
	states,
	priorities,
	types,
	repeats,
	weekdays,
	add,
	diff,
	mins,
	clock,
	anchor,
} from "./product";
import type { Context } from "./work";
export function Editor({
	c,
	base,
	close,
}: {
	c: Context;
	base: Item;
	close: () => void;
}) {
	const [x, set] = useState(base),
		[error, fail] = useState(""),
		[busy, lock] = useState(false);
	const [snapshot] = useState(c);
	const modal = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		modal.current?.showModal();
	}, []);
	const patch = (p: Partial<Item>) => set((old) => ({ ...old, ...p }));
	const task = x.kind === "task",
		event = x.kind === "event",
		project = x.kind === "project",
		habit = x.kind === "habit";
	const saved = c.values.has(x.id);
	const field = (
		label: string,
		k: keyof Item,
		type = "text",
		min?: number,
		max?: number,
	) => (
		<label>
			{label}
			<input
				type={type}
				min={min ?? (type === "date" ? "1900-01-01" : undefined)}
				max={max ?? (type === "date" ? "2200-12-31" : undefined)}
				step={k === "target" && x.metric !== "Count" ? "0.001" : undefined}
				maxLength={200}
				required={
					k === "title" ||
					type === "number" ||
					(k === "start" && (habit || event))
				}
				value={String(x[k])}
				onChange={(e) =>
					patch({
						[k]: type === "number" ? Number(e.target.value) : e.target.value,
					})
				}
			/>
		</label>
	);
	const select = (label: string, k: keyof Item, list: string[]) => (
		<label>
			{label}
			<select
				value={String(x[k])}
				onChange={(e) => patch({ [k]: e.target.value })}
			>
				{list.map((s) => (
					<option key={s}>{s}</option>
				))}
			</select>
		</label>
	);
	const days = (label: string, k: "days" | "rest") => (
		<div>
			{label}
			<div className="bar">
				{weekdays.map((s, i) => (
					<button
						type="button"
						key={s}
						aria-pressed={x[k].includes(i)}
						onClick={() =>
							patch({
								[k]: x[k].includes(i)
									? x[k].filter((n) => n !== i)
									: [...x[k], i],
							})
						}
					>
						{s}
					</button>
				))}
			</div>
		</div>
	);
	const checks = (
		list: { id: string; title: string }[],
		k: "files" | "members",
	) =>
		list.map((y) => (
			<label className="tick" key={y.id}>
				<input
					type="checkbox"
					checked={x[k].includes(y.id)}
					onChange={(e) =>
						patch({
							[k]: e.target.checked
								? [...x[k], y.id]
								: x[k].filter((id) => id !== y.id),
						})
					}
				/>
				{y.title}
			</label>
		));
	const files = c.rows
		.filter((r) => r.value && r.id.startsWith("file/"))
		.map((r) => ({ id: r.id, title: JSON.parse(r.value || "{}").name }));
	const endMinute = mins(x.time) + x.minutes;
	const finish =
		x.start && x.time
			? `${add(x.start, Math.floor(endMinute / 1440))}T${clock(endMinute)}`
			: "";
	async function apply(remove = false) {
		if (busy) return;
		lock(true);
		try {
			if (remove) {
				if (
					!confirm(
						x.occurrence
							? "Remove only this occurrence?"
							: "Delete this " +
									x.kind +
									" and any repeats? Linked records stay in Play.",
					)
				)
					return;
				if (x.occurrence) await snapshot.update(base, { skip: true });
				else {
					if (snapshot.values.get(x.id) !== c.values.get(x.id))
						throw Error("Record changed. Reopen before deleting.");
					await c.db.save(x.id, null);
				}
			} else {
				const title = x.title.trim();
				if (!title || x.steps.some((s) => !s.title.trim()))
					throw Error("Enter a title for each item.");
				if (!(event && x.time) && x.end && x.end < x.start)
					throw Error("End must follow the start.");
				if (x.house && !x.start && !x.occurrence)
					throw Error("Choose a scheduled date for this household task.");
				if (x.time && !x.start)
					throw Error("Choose a scheduled date for this time.");
				if (x.repeat !== "Never" && !x.occurrence) {
					if (!anchor(x) || (x.until && x.until < anchor(x)))
						throw Error("Choose a start or deadline before the last repeat.");
					if (
						(x.repeat === "Weekdays" ||
							(x.repeat === "Custom" && x.unit === "Weekdays")) &&
						!x.days.length
					)
						throw Error("Select repeat days.");
				}
				if (
					habit &&
					weekdays.every(
						(_, i) =>
							x.rest.includes(i) || (x.days.length && !x.days.includes(i)),
					)
				)
					throw Error("Leave at least one active day.");
				if (
					x.kind === "routine" &&
					!x.members.some((id) => c.habits.some((h) => h.id === id))
				)
					throw Error("Choose at least one habit.");
				await snapshot.update(base, {
					...x,
					members: x.members.filter((id) => c.habits.some((h) => h.id === id)),
					files: x.files.filter((id) => c.values.has(id)),
					title,
					...(event && x.time ? { end: "" } : {}),
				});
			}
			close();
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<dialog ref={modal} aria-label={`Edit ${x.kind}`} onCancel={close}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void apply();
				}}
			>
				<div className="bar">
					<h2>
						{x.occurrence
							? "This occurrence"
							: saved && x.repeat !== "Never"
								? "Entire series"
								: (saved ? "Edit " : "New ") + x.kind}
					</h2>
					<button type="button" onClick={close}>
						Cancel
					</button>
				</div>
				{x.occurrence && (
					<button
						type="button"
						onClick={() => c.open(c.items.find((y) => y.id === x.id) as Item)}
					>
						Edit entire series instead
					</button>
				)}
				{field("Title", "title")}
				<label>
					Description
					<textarea
						rows={3}
						maxLength={12000}
						value={x.notes}
						onChange={(e) => patch({ notes: e.target.value })}
					/>
				</label>
				<div className="pair">
					<label>
						Category
						<select
							value={x.category}
							onChange={(e) => patch({ category: e.target.value })}
						>
							<option value="">None</option>
							{c.categories.map((r) => (
								<option key={r.id} value={r.id}>
									{r.value}
								</option>
							))}
						</select>
					</label>
					{task && select("Status", "status", states)}
					{project &&
						select("Status", "status", [
							"Active",
							"On hold",
							"Completed",
							"Archived",
						])}
					{(task || project) && (
						<label>
							Goal
							<select
								value={x.goal || ""}
								onChange={(e) => patch({ goal: e.target.value })}
							>
								<option value="">None</option>
								{all(c, "goal").map((g) => (
									<option key={g.id} value={g.id}>
										{g.title}
									</option>
								))}
							</select>
						</label>
					)}
					{task && (
						<label>
							Household
							<select
								value={x.house || ""}
								onChange={(e) =>
									patch({ house: e.target.value as Item["house"] })
								}
							>
								<option value="">None</option>
								<option>Chore</option>
								<option>Maintenance</option>
							</select>
						</label>
					)}
					{task && select("Priority", "priority", priorities)}
					{task && field("Deadline", "due", "date")}
					{x.kind !== "routine" &&
						field(task ? "Scheduled date" : "Start date", "start", "date")}
					{(project || habit || (event && !x.time)) &&
						field("End date", "end", "date")}
					{(task || event) &&
						field("Start time · blank for all day", "time", "time")}
					{event && finish && (
						<label>
							Ends
							<input
								type="datetime-local"
								value={finish}
								onChange={(e) => {
									const s = e.target.value;
									if (s) {
										const n =
											diff(s.slice(0, 10), x.start) * 1440 +
											mins(s.slice(11)) -
											mins(x.time);
										if (n > 0) patch({ minutes: n });
									}
								}}
							/>
						</label>
					)}
					{(task || event) &&
						x.time &&
						field("Block minutes", "minutes", "number", 1, 525600)}
					{task &&
						field("Estimate in minutes", "estimate", "number", 1, 525600)}
					{task && field("In-app reminder", "remind", "datetime-local")}
					{task && field("Tags", "tags")}
					{event && field("Location", "location")}
					{(task || event) && field("Block color", "color", "color")}
					{(task || event) && (
						<label>
							{task ? "Project" : "Linked record"}
							<select
								value={task ? x.project : x.link}
								onChange={(e) =>
									patch({ [task ? "project" : "link"]: e.target.value })
								}
							>
								<option value="">None</option>
								{event &&
									c.docs
										.filter((d) =>
											["goal", "challenge", "bucket"].includes(d.kind),
										)
										.map((d) => (
											<option key={d.id} value={d.id}>
												{d.title}
											</option>
										))}
								{(task
									? c.projects
									: c.items.filter((y) => y.kind !== "event")
								).map((y) => (
									<option key={y.id} value={y.id}>
										{y.title}
									</option>
								))}
							</select>
						</label>
					)}
					{habit && select("Tracking", "metric", types)}
					{habit &&
						x.metric !== "Binary" &&
						field(
							x.metric === "Weekly target" ? "Target per week" : "Daily target",
							"target",
							"number",
							x.metric === "Count" ? 1 : 0.001,
							999999999,
						)}
					{habit && field("Unit", "measure")}
					{habit && field("Every N days", "interval", "number", 1, 365)}
				</div>
				{habit && (
					<>
						{days("Active days · blank for every day", "days")}
						{days("Rest days", "rest")}
						<label className="tick">
							<input
								type="checkbox"
								checked={x.archived}
								onChange={(e) => patch({ archived: e.target.checked })}
							/>
							Archived
						</label>
					</>
				)}
				{x.kind === "routine" && (
					<>
						<h3>Choose habits in order</h3>
						{!c.habits.length && <p>Create a habit first.</p>}
						{checks(c.habits, "members")}
						{x.members.map((id, i) => (
							<button
								type="button"
								key={id}
								disabled={!i}
								onClick={() => {
									const members = [...x.members];
									members.splice(i - 1, 0, ...members.splice(i, 1));
									patch({ members });
								}}
							>
								↑ {i + 1}.{" "}
								{c.habits.find((y) => y.id === id)?.title || "Removed habit"}
							</button>
						))}
					</>
				)}
				{task && x.start && (
					<button type="button" onClick={() => patch({ start: "", time: "" })}>
						Unschedule
					</button>
				)}
				{(event || task) && !x.occurrence && (
					<>
						{select("Repeat", "repeat", repeats)}
						{x.repeat === "Custom" && (
							<div className="pair">
								{field("Every", "interval", "number", 1, 1000)}
								{select("Frequency", "unit", repeats.slice(1, -1))}
							</div>
						)}
						{(x.repeat === "Weekdays" ||
							(x.repeat === "Custom" && x.unit === "Weekdays")) &&
							days("Repeat on", "days")}
						{x.repeat !== "Never" && field("Repeat until", "until", "date")}
					</>
				)}
				{(project || task) && (
					<details open={!!x.steps.length}>
						<summary>
							{project ? "Milestones" : "Subtasks"} · {x.steps.length}
						</summary>
						{x.steps.map((s) => {
							const edit = (p: Partial<typeof s>) =>
								patch({
									steps: x.steps.map((y) => (y === s ? { ...y, ...p } : y)),
								});
							return (
								<div className="bar" key={s.id}>
									<input
										aria-label="Done"
										type="checkbox"
										checked={s.done}
										onChange={(e) => edit({ done: e.target.checked })}
									/>
									<input
										aria-label="Step title"
										maxLength={200}
										required
										value={s.title}
										onChange={(e) => edit({ title: e.target.value })}
									/>
									{project && (
										<input
											aria-label="Milestone date"
											type="date"
											value={s.date}
											onChange={(e) => edit({ date: e.target.value })}
										/>
									)}
									<button
										type="button"
										onClick={() =>
											patch({ steps: x.steps.filter((y) => y !== s) })
										}
									>
										Remove
									</button>
								</div>
							);
						})}
						<button
							type="button"
							onClick={() =>
								patch({
									steps: [
										...x.steps,
										{
											id: crypto.randomUUID(),
											title: "",
											done: false,
											date: "",
										},
									],
								})
							}
						>
							Add {project ? "milestone" : "subtask"}
						</button>
					</details>
				)}
				{task && (
					<details>
						<summary>Attachments · {x.files.length}</summary>
						<p>Files are saved separately in Storage.</p>
						<input
							aria-label="Attach file"
							type="file"
							accept="image/png,image/jpeg,image/webp,application/pdf"
							onChange={async (e) => {
								const file = e.target.files?.[0];
								if (!file) return;
								lock(true);
								try {
									const id = await c.db.attach(file.name, file);
									patch({ files: [...x.files, id] });
								} catch (e) {
									fail((e as Error).message);
								} finally {
									lock(false);
								}
							}}
						/>
						{checks(files, "files")}
						{files
							.filter((y) => x.files.includes(y.id))
							.map((y) => (
								<button
									type="button"
									key={y.id}
									onClick={async () => {
										try {
											const blob = await c.db.download(
												{
													id: y.id,
													value: c.values.get(y.id) || null,
													version: 0,
												},
												c.objects,
											);
											const a = document.createElement("a");
											a.href = URL.createObjectURL(blob);
											a.download = y.title;
											a.click();
											setTimeout(() => URL.revokeObjectURL(a.href), 30000);
										} catch (e) {
											fail((e as Error).message);
										}
									}}
								>
									Download {y.title}
								</button>
							))}
					</details>
				)}
				{saved && (
					<small>
						Created {new Date(x.created).toLocaleString()} · Updated{" "}
						{new Date(x.updated).toLocaleString()}
					</small>
				)}
				<div className="foot">
					{error && <p role="alert">{error}</p>}
					<div className="bar">
						{saved && (
							<button type="button" disabled={busy} onClick={() => apply(true)}>
								Delete
							</button>
						)}
						<button disabled={busy} className="primary" type="submit">
							Save {x.occurrence ? "occurrence" : x.kind}
						</button>
					</div>
				</div>
			</form>
		</dialog>
	);
}
