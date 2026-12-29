import { Photo, Upload } from "./media";
import { useEffect, useRef, useState } from "react";
import { type Doc, all, persist, hit, score } from "./model";
import type { Context } from "../work";
import { priorities } from "../product";
export default function Edit({
	c,
	initial,
	close,
}: {
	c: Context;
	initial: Doc;
	close: () => void;
}) {
	const [x, set] = useState(initial),
		[base] = useState(c),
		[error, fail] = useState(""),
		[busy, lock] = useState(false);
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	function patch(p: Partial<Doc>) {
		set((old) => ({ ...old, ...p }) as Doc);
	}
	const existing = base.values.has(x.id);
	const field = (
		label: string,
		k: string,
		type = "text",
		required = false,
		min?: number,
		max?: number,
	) => {
		const value = String(Reflect.get(x, k) ?? "");
		const onChange = (
			e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
		) =>
			patch({
				[k]: type === "number" ? Number(e.target.value) : e.target.value,
			});
		return (
			<label htmlFor={`vision-${k}`}>
				{label}
				{type === "long" ? (
					<textarea
						id={`vision-${k}`}
						rows={3}
						maxLength={10000}
						value={value}
						onChange={onChange}
					/>
				) : (
					<input
						id={`vision-${k}`}
						type={type}
						maxLength={200}
						required={required}
						min={type === "date" ? "1900-01-01" : min}
						max={
							type === "date"
								? ["date", "completed"].includes(k)
									? c.today
									: "2200-12-31"
								: max
						}
						value={value}
						onChange={onChange}
					/>
				)}
			</label>
		);
	};
	const choice = (label: string, k: string, options: string[]) => (
		<label>
			{label}
			<select
				value={Reflect.get(x, k)}
				onChange={(e) => patch({ [k]: e.target.value })}
			>
				{options.map((v) => (
					<option key={v}>{v}</option>
				))}
			</select>
		</label>
	);
	const link = (kind: "goal" | "area", label: string, required = false) => (
		<label>
			{label}
			<select
				required={required}
				value={Reflect.get(x, kind)}
				onChange={(e) => patch({ [kind]: e.target.value })}
			>
				<option value="">None</option>
				{c.docs
					.filter(
						(y) =>
							y.kind === kind &&
							(!("archived" in y) ||
								!y.archived ||
								y.id === Reflect.get(x, kind)),
					)
					.map((y) => (
						<option key={y.id} value={y.id}>
							{y.title}
						</option>
					))}
			</select>
		</label>
	);
	const area = link("area", "Life category");
	const goal = link("goal", "Linked goal");
	async function save(remove = false) {
		if (busy) return;
		lock(true);
		fail("");
		try {
			if (
				remove &&
				!confirm(
					`Delete this ${x.kind}? This also removes it from synced views.`,
				)
			)
				return;
			if (!remove) {
				if (!x.title.trim()) throw Error("Enter a title.");
				if ("start" in x && x.end && x.end < x.start)
					throw Error("End date must follow the start.");
				if (x.kind === "goal" && x.milestones.some((m) => !m.title.trim()))
					throw Error("Name each milestone.");
				if (
					x.kind === "rating" &&
					all(c, "rating").some(
						(r) => r.id !== x.id && r.area === x.area && r.date === x.date,
					)
				)
					throw Error("Edit the existing rating for this date.");
				if (
					x.kind === "bucket" &&
					x.cost &&
					!/^\d{1,12}([.]\d{1,2})?$/.test(x.cost)
				)
					throw Error("Use a positive amount with up to two decimal places.");
			}
			const value = { ...x, title: x.title.trim() };
			if (value.kind === "goal" || value.kind === "bucket")
				value.completed =
					value.status === "Completed"
						? value.completed || c.today
						: value.status === "Archived"
							? value.completed
							: "";
			await persist(base, value, remove);
			close();
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<dialog ref={ref} onCancel={close} aria-label={`Edit ${x.kind}`}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<div className="bar">
					<h2>
						{existing ? "Edit" : "New"}{" "}
						{x.kind === "area"
							? "life category"
							: x.kind === "bucket"
								? "bucket item"
								: x.kind}
					</h2>
					<button type="button" onClick={close}>
						Cancel
					</button>
				</div>
				{x.kind !== "rating" && field("Title", "title", "text", true)}
				{x.kind !== "area" &&
					field(
						x.kind === "rating" ? "Reflection" : "Description",
						"notes",
						"long",
					)}
				{x.kind === "goal" && (
					<>
						{area}
						{!all(c, "area").length && (
							<small>Add life categories in Life Wheel.</small>
						)}
						<div className="pair">
							{field("Start date", "start", "date", true)}
							{field("Target date", "end", "date")}
							{choice("Status", "status", [
								"Active",
								"On hold",
								"Completed",
								"Archived",
							])}
							{x.status === "Completed" &&
								field("Completed on", "completed", "date")}
							{!x.milestones.length &&
								field("Manual progress (%)", "manual", "number", true, 0, 100)}
						</div>
						<h3>Milestones · {score(x)}%</h3>
						{x.milestones.map((m) => {
							const change = (p: Partial<typeof m>) =>
								patch({
									milestones: x.milestones.map((y) =>
										y === m ? { ...m, ...p } : y,
									),
								});
							return (
								<section key={m.id}>
									<input
										aria-label="Milestone title"
										required
										maxLength={200}
										value={m.title}
										onChange={(e) => change({ title: e.target.value })}
									/>
									<label>
										Details
										<textarea
											value={m.notes}
											maxLength={4000}
											onChange={(e) => change({ notes: e.target.value })}
										/>
									</label>
									<label>
										Due date
										<input
											type="date"
											value={m.due}
											onChange={(e) => change({ due: e.target.value })}
										/>
									</label>
									<div className="bar">
										<button
											type="button"
											aria-pressed={hit(m)}
											onClick={() =>
												change({
													history: [...m.history, new Date().toISOString()],
												})
											}
										>
											{hit(m) ? "Reopen milestone" : "Complete milestone"}
										</button>
										<button
											type="button"
											onClick={() =>
												patch({
													milestones: x.milestones.filter((y) => y !== m),
												})
											}
										>
											Remove
										</button>
									</div>
									{m.history.map((stamp, i) => (
										<small key={stamp}>
											{i % 2 ? "Reopened" : "Completed"} ·{" "}
											{new Date(stamp).toLocaleString(undefined, {
												timeZone: c.zone,
											})}
										</small>
									))}
								</section>
							);
						})}
						<button
							type="button"
							onClick={() =>
								patch({
									milestones: [
										...x.milestones,
										{
											id: crypto.randomUUID(),
											title: "",
											notes: "",
											due: "",
											history: [],
										},
									],
								})
							}
						>
							Add milestone
						</button>
						<small>
							Choose this goal in the task or project editor to link it. Links
							leave milestone progress unchanged.
						</small>
					</>
				)}
				{x.kind === "challenge" && (
					<>
						<div className="pair">
							{field("Start date", "start", "date", true)}
							{field("End date", "end", "date", true)}
						</div>
						{choice("Status", "status", [
							"Active",
							"Paused",
							"Completed",
							"Archived",
						])}
					</>
				)}
				{x.kind === "rating" && (
					<>
						{link("area", "Life category", true)}
						{field("Assessment date", "date", "date", true)}
						<div className="pair">
							{field("Satisfaction", "score", "number", true, 1, 10)}
							{field("Importance", "importance", "number", true, 1, 10)}
						</div>
						{goal}
					</>
				)}
				{x.kind === "bucket" && (
					<>
						{area}
						{goal}
						<div className="pair">
							{choice("Priority", "priority", priorities)}
							{field("Target date", "end", "date")}
							{field(`Estimated cost (${x.currency})`, "cost")}
							{choice("Status", "status", ["Planned", "Completed", "Archived"])}
							{x.status === "Completed" &&
								field("Completed on", "completed", "date")}
						</div>
						{field("Memories", "memories", "long")}
					</>
				)}

				{x.kind === "bucket" && (
					<>
						<Upload
							c={c}
							label="Cover image"
							busy={lock}
							onAdd={(cover) => patch({ cover })}
						/>
						{x.cover && (
							<>
								<Photo c={c} id={x.cover} alt={x.title} />
								<button type="button" onClick={() => patch({ cover: "" })}>
									Remove cover
								</button>
							</>
						)}
						<Upload
							c={c}
							label="Memory photo"
							busy={lock}
							onAdd={(id) => patch({ photos: [...x.photos, id] })}
						/>
						{x.photos.map((id) => (
							<div key={id}>
								<Photo c={c} id={id} alt={x.title} />
								<button
									type="button"
									onClick={() =>
										patch({ photos: x.photos.filter((y) => y !== id) })
									}
								>
									Remove photo
								</button>
							</div>
						))}
					</>
				)}
				{x.kind === "bucket" && (
					<small>
						Images are compressed and saved separately in private Storage.
						Remove files there when no longer needed.
					</small>
				)}
				<div className="foot">
					{error && <p role="alert">{error}</p>}
					<div className="bar">
						{existing && (
							<button type="button" disabled={busy} onClick={() => save(true)}>
								Delete
							</button>
						)}
						<button type="submit" disabled={busy} className="primary">
							Save {x.kind}
						</button>
					</div>
				</div>
			</form>
		</dialog>
	);
}
