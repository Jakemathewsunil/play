import { useState } from "react";
import { Plus } from "lucide-react";
import { Cap, Chip, Cover, Track, cash, monthYear, short } from "../ui";
import type { Context } from "../work";
import { type Life, make, rows, save } from "./model";
import { sum, units, validate } from "./money";

/** How far a savings goal has come. Uses the same records as Money > Savings. */
export function saved(c: Context, x: Life) {
	const entries = rows(c, "contribution")
		.filter((y) => y.saving === x.id)
		.sort(
			(a, b) =>
				b.date.localeCompare(a.date) || b.created.localeCompare(a.created),
		);
	const now = sum(entries),
		target = units(x.amount, x.currency);
	return {
		entries,
		now,
		target,
		full: now >= target,
		percent: target ? Math.min(100, Number((now * 100n) / target)) : 0,
	};
}
function SaveCard({ c, x }: { c: Context; x: Life }) {
	const { entries, now, target, full, percent } = saved(c, x);
	const [text, type] = useState(""),
		[error, fail] = useState(""),
		[busy, lock] = useState(false);
	const money = (n: bigint) => cash(n, x.currency);
	async function add() {
		if (busy) return;
		lock(true);
		fail("");
		try {
			const entry = make("contribution", c.today, {
				title: x.title,
				saving: x.id,
				currency: x.currency,
				amount: text.replace(/[,\s]/g, ""),
			});
			validate(entry, c.life);
			await save(c, entry);
			type("");
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<article className="card tileCard">
			<Cover c={c} title={x.title} />
			<button
				type="button"
				className="plain name"
				onClick={() => c.lifeEdit(x)}
			>
				{x.title}
			</button>
			<div className="chips">
				{full ? (
					<Chip tone="sage">Fully saved</Chip>
				) : (
					<Chip>By {monthYear(x.date)}</Chip>
				)}
			</div>
			{x.notes && <p className="clamp">{x.notes}</p>}
			<p className="saveSum">
				<b>{money(now)}</b> of {money(target)}
			</p>
			<div className="trackRow">
				<Track label={`${x.title} saved`} value={percent} />
				<span>{percent}%</span>
			</div>
			<small>
				{now > target
					? `${money(now - target)} extra`
					: full
						? "You did it 🎉"
						: `${money(target - now)} to go`}
			</small>
			<form
				className="saveAdd"
				onSubmit={(e) => {
					e.preventDefault();
					void add();
				}}
			>
				<input
					aria-label={`Amount to add to ${x.title}`}
					placeholder="Amount"
					inputMode="decimal"
					maxLength={20}
					required
					value={text}
					onChange={(e) => {
						fail("");
						type(e.target.value);
					}}
				/>
				<button type="submit" className="primary" disabled={busy}>
					<Plus />
					Add money
				</button>
			</form>
			{error && <p role="alert">{error}</p>}
			{entries.length > 0 && (
				<details>
					<summary>Money added ({entries.length})</summary>
					{entries.map((y) => (
						<button
							type="button"
							className="plain line"
							key={y.id}
							aria-label={`Edit ${money(units(y.amount, y.currency))} added ${short(y.date)}`}
							onClick={() => c.lifeEdit(y)}
						>
							{money(units(y.amount, y.currency))}
							<span>{short(y.date)}</span>
						</button>
					))}
				</details>
			)}
		</article>
	);
}
export function SavingGoals({ c }: { c: Context }) {
	const list = rows(c, "saving")
		.map((x) => ({ x, full: saved(c, x).full }))
		.sort((a, b) => +a.full - +b.full || a.x.date.localeCompare(b.x.date));
	if (!list.length) return null;
	return (
		<>
			<Cap>Saving up for</Cap>
			<div className="grid4">
				{list.map(({ x }) => (
					<SaveCard key={x.id} c={c} x={x} />
				))}
			</div>
		</>
	);
}
