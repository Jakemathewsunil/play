import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import type { Context } from "../work";
import { Card, Chip, Cover, Head, Seg, cash, short } from "../ui";
import {
	balance,
	book,
	type Debt,
	type Debtor,
	effect,
	readDebt,
} from "./debt";
import { currency } from "./model";
type Page = ReturnType<typeof book>[number];
/** The final amount in words, the way Splitwise says it. */
function result({ p, list, total }: Page, code: string) {
	if (!total) return list.length ? "All settled up" : "Nothing added yet";
	const sum = cash(total < 0n ? -total : total, code);
	// "More" only once part of it has been paid back.
	const more = list.some((x) => effect(x) > 0n !== total > 0n) ? " more" : "";
	return total > 0n
		? `${p.title} owes you ${sum}${more}`
		: `You owe ${p.title} ${sum}${more}`;
}
const did = (x: Pick<Debt, "by" | "move">, name: string) =>
	x.move === "owes"
		? x.by === "me"
			? `You owe ${name}`
			: `${name} owes you`
		: x.by === "me"
			? `You paid ${name}`
			: `${name} paid you`;
export function Debts({ c, close }: { c: Context; close: () => void }) {
	const code = currency(c),
		pages = book(c.values, code);
	const [id, choose] = useState(""),
		[adding, show] = useState(false),
		[name, type] = useState(""),
		[error, fail] = useState("");
	const page = pages.find((x) => x.p.id === id);
	if (page) return <Person c={c} code={code} page={page} back={() => choose("")} />;
	const owed = pages.reduce((n, x) => (x.total > 0n ? n + x.total : n), 0n),
		owe = pages.reduce((n, x) => (x.total < 0n ? n - x.total : n), 0n),
		net = owed - owe;
	return (
		<>
			<Head
				title="Debts"
				sub="Who owes you, and who you owe."
				right={
					<div className="bar">
						<button type="button" onClick={close}>
							<ArrowLeft />
							Money
						</button>
						<button type="button" className="primary" onClick={() => show(true)}>
							<Plus />
							Add person
						</button>
					</div>
				}
			/>
			{adding && (
				<Card title="Add person">
					<form
						className="bar"
						onSubmit={(e) => {
							e.preventDefault();
							const title = name.trim();
							if (!title) return;
							if (
								pages.some(
									(x) => x.p.title.toLowerCase() === title.toLowerCase(),
								)
							) {
								fail(`${title} is already here.`);
								return;
							}
							const p: Debtor = {
								id: `debtor/${crypto.randomUUID()}`,
								title,
								created: new Date().toISOString(),
							};
							c.run(async () => {
								await c.db.save(p.id, JSON.stringify(p));
								type("");
								show(false);
							});
						}}
					>
						<input
							// biome-ignore lint/a11y/noAutofocus: opened by the Add person button
							autoFocus
							aria-label="Name"
							placeholder="Name"
							maxLength={60}
							value={name}
							onChange={(e) => {
								type(e.target.value);
								fail("");
							}}
						/>
						<button type="submit" className="primary" disabled={!name.trim()}>
							Add
						</button>
						<button
							type="button"
							onClick={() => {
								show(false);
								type("");
								fail("");
							}}
						>
							Cancel
						</button>
					</form>
					{error && <p role="alert">{error}</p>}
				</Card>
			)}
			{pages.length > 0 && (
				<Card>
					<div className="debtTotals">
						<p>
							<small>You are owed</small>
							<b className="figure plus">{cash(owed, code)}</b>
						</p>
						<p>
							<small>You owe</small>
							<b className="figure negative">{cash(owe, code)}</b>
						</p>
						<p>
							<small>Overall</small>
							<b className="figure">
								{net === 0n
									? "Even"
									: net > 0n
										? `${cash(net, code)} to get`
										: `${cash(-net, code)} to give`}
							</b>
						</p>
					</div>
				</Card>
			)}
			{!pages.length && !adding && (
				<Card>
					<p>Add a person to keep track of what is owed between you.</p>
				</Card>
			)}
			<div className="grid4">
				{pages.map((x) => {
					const last = x.list.at(-1);
					return (
						<article className="card tileCard debtor" key={x.p.id}>
							<Cover
								c={c}
								title={x.p.title}
								icon={x.p.title.slice(0, 1).toUpperCase()}
							/>
							<button
								type="button"
								className="plain name stretch"
								onClick={() => choose(x.p.id)}
							>
								{x.p.title}
							</button>
							<p className={x.total > 0n ? "plus" : x.total ? "negative" : ""}>
								{result(x, code)}
							</p>
							{last && (
								<small>
									Last: {did(last, x.p.title)}{" "}
									{cash(balance([{ ...last, by: "them", move: "owes" }]), code)},{" "}
									{short(last.date)}
								</small>
							)}
						</article>
					);
				})}
			</div>
		</>
	);
}
const choices: [string, (n: string) => string][] = [
	["them paid", (n) => `${n} paid me`],
	["them owes", (n) => `${n} owes me`],
	["me paid", (n) => `I paid ${n}`],
	["me owes", (n) => `I owe ${n}`],
];
function Person({
	c,
	code,
	page,
	back,
}: {
	c: Context;
	code: string;
	page: Page;
	back: () => void;
}) {
	const { p, list, total } = page;
	const [text, type] = useState(""),
		[chosen, choose] = useState(""),
		[busy, lock] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const read = text.trim() ? readDebt(text, p.title, c.today, code) : undefined;
	const pick = chosen || (read?.by ? `${read.by} ${read.move}` : "");
	const [by, move] = pick.split(" ") as [Debt["by"], Debt["move"]];
	const entry: Debt | undefined =
		read?.amount && pick
			? {
					id: `debt/${crypto.randomUUID()}`,
					person: p.id,
					by,
					move,
					amount: read.amount,
					currency: code,
					date: read.date,
					title: read.title,
					text: text.trim(),
					created: new Date().toISOString(),
				}
			: undefined;
	const size = (x: Debt) => {
		const n = effect(x);
		return cash(n < 0n ? -n : n, code);
	};
	let running = 0n;
	const history = list.map((x) => {
		running += effect(x);
		return { x, after: running };
	});
	const after = (n: bigint) =>
		!n
			? "Settled"
			: n > 0n
				? `Owes you ${cash(n, code)}`
				: `You owe ${cash(-n, code)}`;
	return (
		<>
			<Head
				title={p.title}
				sub={result(page, code)}
				right={
					<div className="bar">
						<button type="button" onClick={back}>
							<ArrowLeft />
							Everyone
						</button>
						<button
							type="button"
							onClick={() => {
								if (
									!confirm(
										list.length
											? `Remove ${p.title} and all ${list.length} entries?`
											: `Remove ${p.title}?`,
									)
								)
									return;
								c.run(async () => {
									const { db } = c;
									await db.transaction("rw", db.rows, db.queue, async () => {
										// Entries in every currency, not only the ones shown.
										for (const [id, s] of c.values)
											if (
												id.startsWith("debt/") &&
												JSON.parse(s).person === p.id
											)
												await db.save(id, null);
										await db.save(p.id, null);
									});
									back();
								});
							}}
						>
							<Trash2 />
							Remove
						</button>
					</div>
				}
			/>
			<form
				className="capture quick debtBox"
				onSubmit={(e) => {
					e.preventDefault();
					if (!entry || busy) return;
					lock(true);
					c.run(async () => {
						try {
							await c.db.save(entry.id, JSON.stringify(entry));
							type("");
							choose("");
							input.current?.focus();
						} finally {
							lock(false);
						}
					});
				}}
			>
				<div className="quickBox">
					<input
						ref={input}
						aria-label={`What happened with ${p.title}`}
						placeholder={`${p.title} owes me 500 for dinner`}
						autoComplete="off"
						maxLength={200}
						value={text}
						onChange={(e) => {
							type(e.target.value);
							if (!e.target.value.trim()) choose("");
						}}
					/>
				</div>
				{read && (
					<section className="quickPreview" aria-label="What Play understood">
						{read.problem ? (
							<p>{read.problem}</p>
						) : (
							<>
								{!pick && <p>Who did what?</p>}
								<Seg
									label="Who did what"
									options={choices.map(
										([k, say]) => [k, say(p.title)] as [string, string],
									)}
									value={pick}
									change={(k) => {
										choose(k);
										input.current?.focus();
									}}
								/>
								{entry && (
									<>
										<p className="name">
											{did(entry, p.title)} {size(entry)}
										</p>
										<div className="chips">
											<Chip>
												{entry.date === c.today ? "Today" : short(entry.date)}
											</Chip>
											{entry.title && <Chip>{entry.title}</Chip>}
											<Chip tone="sage">
												After this: {after(total + effect(entry))}
											</Chip>
										</div>
										<div className="bar">
											<button type="submit" className="primary" disabled={busy}>
												<Plus />
												Save
											</button>
											<small>or press Enter</small>
										</div>
									</>
								)}
							</>
						)}
					</section>
				)}
			</form>
			<Card title="History" right={<small>{after(total)}</small>}>
				{!list.length && <p>Type what happened above and it shows up here.</p>}
				{history.reverse().map(({ x, after: n }) => (
					<div className="line debtLine" key={x.id}>
						<div>
							{did(x, p.title)} {size(x)}
							<small>
								{[short(x.date), x.title].filter(Boolean).join(" · ")}
							</small>
						</div>
						<small>{after(n)}</small>
						<button
							type="button"
							className="plain"
							aria-label={`Delete ${did(x, p.title)} ${size(x)}`}
							onClick={() => {
								if (confirm("Delete this entry?"))
									c.run(() => c.db.save(x.id, null));
							}}
						>
							<Trash2 />
						</button>
					</div>
				))}
			</Card>
		</>
	);
}
