import { useEffect, useRef, useState } from "react";
import type { Context } from "../work";
import { type Life, names, save, schema } from "./model";
import { validate } from "./money";
import { Upload, Photo } from "../vision/media";
const labels: Record<string, string> = {
	date: "Date",
	end: "End date",
	flow: "Type",
	method: "Payment method",
	merchant: "Merchant or source",
	reference: "Import reference",
	cycle: "Frequency",
	channel: "Interaction type",
	next: "Next contact",
	url: "Link",
	bucket: "Bucket item",
	event: "Linked event",
};
export default function LifeEditor({
	c,
	initial,
	close,
}: {
	c: Context;
	initial: Life;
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
	const patch = (p: Partial<Life>) => set((old) => ({ ...old, ...p }));
	const existing = base.values.has(x.id),
		kind = x.kind;
	const categories = Array.from(
		new Set(
			c.life
				.filter(
					(y) =>
						y.category &&
						(kind === "person"
							? y.kind === "person"
							: kind === "pack"
								? y.kind === "pack"
								: !["person", "pack"].includes(y.kind)),
				)
				.map((y) => y.category),
		),
	);
	async function apply(remove = false) {
		if (busy) return;
		lock(true);
		fail("");
		try {
			if (remove) {
				if (c.life.some((y) => y.trip === x.id || y.person === x.id))
					throw Error("Remove linked entries first.");
				const entries = c.life.filter((y) => y.saving === x.id);
				if (
					!confirm(
						`Delete ${x.title}${entries.length ? ` and the money added to it (${entries.length})` : ""} from synced devices?`,
					)
				)
					return;
				if (entries.length) {
					await c.db.transaction("rw", c.db.rows, c.db.queue, async () => {
						for (const y of entries) await save(c, y, true);
						await save(base, x, true);
					});
					close();
					return;
				}
			}
			const value = {
				...x,
				title: x.title.trim(),
				...("category" in x ? { category: x.category.trim() } : {}),
				...(x.reference ? { reference: x.reference.trim() } : {}),
			};
			if (!remove) validate(value, c.life);
			await save(base, value, remove);
			close();
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	function input(k: string, t: string) {
		const value = Reflect.get(x, k),
			change = (v: string) => patch({ [k]: v });
		const label =
			k === "date" && kind === "bill"
				? "First due date"
				: k === "date" && kind === "subscription"
					? "First billing date"
					: k === "date" && kind === "saving"
						? "Target date"
						: k === "date" && kind === "trip"
							? "Start date"
							: k === "category" && kind === "person"
								? "Relationship"
								: k === "amount" && kind === "saving"
									? "Target amount"
									: labels[k] || k[0].toUpperCase() + k.slice(1);
		if (
			[
				"currency",
				"fingerprint",
				"trip",
				"saving",
				"person",
				"bill",
				"due",
				// No longer offered. The database still needs the field on every person.
				"goal",
			].includes(k)
		)
			return null;
		if (t === "photos" || t === "image") {
			const ids = t === "photos" ? x.photos : x.image ? [x.image] : [];
			return (
				<div key={k}>
					<Upload
						c={c}
						label={t === "photos" ? "Memory photo" : "Image"}
						busy={lock}
						onAdd={(id) =>
							t === "photos" ? patch({ photos: [...x.photos, id] }) : change(id)
						}
					/>
					{ids.map((id) => (
						<div key={id}>
							<Photo c={c} id={id} alt={x.title} />
							<button
								type="button"
								onClick={() =>
									t === "photos"
										? patch({ photos: x.photos.filter((y) => y !== id) })
										: change("")
								}
							>
								Remove image
							</button>
						</div>
					))}
				</div>
			);
		}
		if (["event", "bucket"].includes(t)) {
			const list =
				t === "event"
					? c.items.filter((y) => y.kind === "event")
					: c.docs.filter((y) => y.kind === t);
			return (
				<label key={k}>
					{label}
					<select value={value} onChange={(e) => change(e.target.value)}>
						<option value="">None</option>
						{list.map((y) => (
							<option key={y.id} value={y.id}>
								{y.title}
							</option>
						))}
					</select>
				</label>
			);
		}
		if (t.includes("|"))
			return (
				<label key={k}>
					{label}
					<select value={value} onChange={(e) => change(e.target.value)}>
						{t.split("|").map((o) => (
							<option key={o}>{o}</option>
						))}
					</select>
				</label>
			);
		return (
			<label key={k}>
				{label}
				{["money", "cost"].includes(t) ? ` (${x.currency})` : ""}
				<input
					aria-label={label}
					type={
						t === "optional"
							? "date"
							: ["date", "time", "url", "email", "number"].includes(t)
								? t
								: "text"
					}
					min={t === "number" ? 1 : t === "date" ? "1900-01-01" : undefined}
					max={
						t === "number" ? 999999 : t === "date" ? "2200-12-31" : undefined
					}
					maxLength={200}
					inputMode={t === "money" || t === "cost" ? "decimal" : undefined}
					list={k === "category" ? "life-categories" : undefined}
					required={["money", "date", "required", "number"].includes(t)}
					value={value}
					onChange={(e) => change(e.target.value)}
				/>
			</label>
		);
	}
	return (
		<dialog ref={ref} aria-label={names[kind]} onCancel={close}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void apply();
				}}
			>
				<div className="bar">
					<h2>
						{existing ? "Edit" : "New"} {names[kind]}
					</h2>
					<button type="button" onClick={close}>
						Cancel
					</button>
				</div>
				<label>
					Title
					<input
						required
						maxLength={200}
						value={x.title}
						onChange={(e) => patch({ title: e.target.value })}
					/>
				</label>
				{kind === "budget" && (
					<small>Leave category blank for the overall monthly budget.</small>
				)}
				{kind === "payment" && (
					<small>
						Due {x.due}. This payment is the expense. Void it to reverse the
						entry.
					</small>
				)}
				<datalist id="life-categories">
					{categories.map((s) => (
						<option key={s} value={s} />
					))}
				</datalist>
				<div className="pair">
					{Object.entries(schema[kind]).map(([k, t]) => input(k, t))}
				</div>
				<label>
					{kind === "person" ? "Notes" : "Description"}
					<textarea
						rows={4}
						maxLength={10000}
						value={x.notes}
						onChange={(e) => patch({ notes: e.target.value })}
					/>
				</label>
				<div className="foot">
					{error && <p role="alert">{error}</p>}
					<div className="bar">
						{existing && kind !== "payment" && (
							<button type="button" disabled={busy} onClick={() => apply(true)}>
								Delete
							</button>
						)}
						<button type="submit" disabled={busy} className="primary">
							Save {names[kind]}
						</button>
					</div>
				</div>
			</form>
		</dialog>
	);
}
