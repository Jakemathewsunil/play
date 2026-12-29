import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import type { Context } from "../work";
import { add, dates, diff, month } from "../product";
import {
	Card,
	Chip,
	Columns,
	Emoji,
	Gauge,
	Head,
	Pick,
	Seg,
	Stepper,
	Track,
	cash,
	dayName,
	emoji,
	monthName,
	monthYear,
	short,
} from "../ui";
import { type Life, currency, create, names } from "./model";
import {
	bills,
	monthly,
	payment,
	sum,
	units,
	ratio,
	equivalents,
	occurrences,
} from "./money";
import { ImportCSV } from "./import";
import { Debts } from "./debts";
export function Metrics({ values }: { values: Record<string, string> }) {
	return (
		<div className="metrics">
			{Object.entries(values).map(([label, value]) => (
				<div key={label}>
					<small>{label}</small>
					<span>{value}</span>
				</div>
			))}
		</div>
	);
}
export function BillList({
	c,
	a,
	b,
	unpaid = false,
}: {
	c: Context;
	a: string;
	b: string;
	unpaid?: boolean;
}) {
	const entries = bills(
		c.life.filter((x) => x.currency === currency(c)),
		a,
		b,
	).filter((y) => !unpaid || y.paid?.status !== "Paid");
	return (
		<>
			{!entries.length && <p>No bills due in this period.</p>}
			{entries.map(({ bill, date, paid }) => {
				const n = diff(date, c.today),
					settled = paid?.status === "Paid";
				return (
					<div className="entry bill" key={bill.id + date}>
						<Emoji>{emoji(bill.title, "🧾")}</Emoji>
						<button
							type="button"
							className="plain subject"
							onClick={() => c.lifeEdit(bill)}
						>
							{bill.title}
							<small>Due {short(date)}</small>
						</button>
						{!settled && (
							<Chip tone={n <= 0 ? "sand" : "sky"}>
								{n < 0
									? `${-n} ${n === -1 ? "day" : "days"} late`
									: n === 0
										? "Due today"
										: `In ${n} ${n === 1 ? "day" : "days"}`}
							</Chip>
						)}
						<b>{cash(units(bill.amount, bill.currency), bill.currency)}</b>
						{settled ? (
							<button type="button" onClick={() => c.lifeEdit(paid)}>
								Paid · {short(paid.date)}
							</button>
						) : (
							<button
								type="button"
								aria-label={`Pay bill ${bill.title}`}
								onClick={() =>
									c.lifeEdit(
										paid
											? { ...paid, status: "Paid", date: c.today }
											: payment(bill, date, c.today),
									)
								}
							>
								Pay
							</button>
						)}
					</div>
				);
			})}
		</>
	);
}
export function Money({ c }: { c: Context }) {
	const [view, set] = useState("Overview"),
		[d, pick] = useState(month(c.today));
	const code = currency(c),
		format = (value: bigint) => cash(value, code);
	const data = monthly(c.life, code, d),
		prev = monthly(c.life, code, month(d, -1)),
		list = c.life.filter((x) => x.currency === code);
	const of = (k: string) => list.filter((x) => x.kind === k);
	const ordered = (xs: Life[]) =>
		xs.sort((a, b) => b.date.localeCompare(a.date));
	const next = add(month(d, 1), -1);
	const newButton = (kind: Life["kind"]) => (
		<button
			type="button"
			className="primary"
			onClick={() =>
				create(c, kind, { date: month(c.today) === d ? c.today : d })
			}
		>
			<Plus />
			New {names[kind]}
		</button>
	);
	function line(x: Life, extra = "") {
		return (
			<button
				type="button"
				key={x.id}
				className="plain line"
				onClick={() => c.lifeEdit(x)}
			>
				<Emoji>{emoji(x.category || x.title, "💳")}</Emoji>
				<div>
					{x.title}
					<small>
						{[
							x.date,
							x.flow,
							x.category,
							x.method,
							x.merchant,
							x.tags,
							x.reference,
							x.status,
							extra,
						]
							.filter(Boolean)
							.join(" · ")}
					</small>
				</div>
				{x.amount && (
					<span className={x.flow === "Income" ? "plus" : ""}>
						{x.flow === "Income" ? "+" : ""}
						{format(units(x.amount, code))}
					</span>
				)}
			</button>
		);
	}
	const subs = of("subscription");
	const annual = subs
		.filter((x) => x.status === "Active")
		.reduce((n, x) => n + equivalents(x).annual, 0n);
	const inMonth = c.today >= d && c.today <= next;
	const due = bills(list, d, next).filter((y) => y.paid?.status !== "Paid"),
		toPay = due.reduce((n, y) => n + units(y.bill.amount, code), 0n);
	// With a budget, "left" follows the budget. Otherwise it follows income.
	const pot = data.budget || data.income,
		left = pot - data.expense,
		safe = left - toPay,
		daysLeft = inMonth ? diff(next, c.today) + 1 : 0;
	const half = Array.from({ length: 6 }, (_, i) => month(d, i - 5)).map((m) => {
		const n = monthly(c.life, code, m).expense;
		return {
			label: monthName(m, "short"),
			value: Number(n),
			text: cash(n, code),
			now: m === d,
		};
	});
	const income = data.entries.filter((x) => x.flow === "Income");
	const goals = of("saving");
	const budgets = data.budgets.filter((x) => x.category);
	const spentOn = (x: Life) =>
		x.category ? data.categories.get(x.category) || 0n : data.expense;
	const over = data.budgets.find((x) => spentOn(x) > units(x.amount, code));
	const overview = (
		<>
			<div className="gridFeature">
				<Card>
					<div className="moneyTop">
						<div>
							<div className="cardHead">
								<h2 className="cap">Left to spend</h2>
								{pot > 0n && (
									<span className="scribble">
										{safe >= 0n ? "You’re doing fine" : "Go easy for a bit"}
									</span>
								)}
							</div>
							<p className="figure big">{format(left)}</p>
							<small>
								of the {format(pot)}{" "}
								{data.budget ? "budgeted for" : "that came in"} this month
							</small>
							<div className="pairFigures">
								<p>
									<b>{format(data.expense)}</b>
									<small>Spent so far</small>
								</p>
								<p>
									<b>{format(toPay)}</b>
									<small>Bills still to pay</small>
								</p>
								<p>
									<b>{format(data.net)}</b>
									<small>Net cash flow</small>
								</p>
							</div>
							<Gauge
								value={pot > 0n ? Number(data.expense) / Number(pot) : 0}
								label={`${ratio(data.expense, pot)} spent`}
							/>
							{daysLeft > 0 && (
								<div className="cardHead">
									<small>
										{daysLeft - 1
											? `${daysLeft - 1} days to go`
											: "Last day of the month"}
									</small>
									<small>
										Safe to spend today:{" "}
										<b>
											{format(safe > 0n ? safe / BigInt(daysLeft) : 0n)}
										</b>
									</small>
								</div>
							)}
							<button
								type="button"
								className="primary"
								onClick={() => set("Spending")}
							>
								See my spending
								<ArrowRight />
							</button>
						</div>
						<div>
							<h2 className="cap">Spent each month</h2>
							<Columns data={half} height={170} />
						</div>
					</div>
				</Card>
				<Card
					title="Money in"
					right={
						<button
							type="button"
							className="plain"
							aria-label="Add income"
							onClick={() =>
								create(c, "transaction", {
									flow: "Income",
									date: inMonth ? c.today : d,
								})
							}
						>
							<Plus />
						</button>
					}
				>
					<p className="figure big">{format(data.income)}</p>
					<small>
						{data.income >= prev.income ? "Up" : "Down"}{" "}
						{format(
							data.income >= prev.income
								? data.income - prev.income
								: prev.income - data.income,
						)}{" "}
						from {monthName(month(d, -1))}
					</small>
					{!income.length && <p>Nothing has come in yet this month.</p>}
					{ordered(income)
						.slice(0, 5)
						.map((x) => (
							<button
								type="button"
								className="plain line"
								key={x.id}
								onClick={() => c.lifeEdit(x)}
							>
								<Emoji>{emoji(x.title, "💼")}</Emoji>
								<div>
									{x.title}
									<small>{short(x.date)}</small>
								</div>
								<Chip tone="sage">Received</Chip>
								<span>+{format(units(x.amount, code))}</span>
							</button>
						))}
				</Card>
			</div>
			<div className="gridFeature">
				<Card
					title="Budget"
					right={
						<>
							{data.budget > 0n && (
								<small>
									{format(data.remaining)} left of {format(data.budget)}
								</small>
							)}
							<button
								type="button"
								className="plain"
								aria-label="Add budget"
								onClick={() => create(c, "budget", { date: d })}
							>
								<Plus />
							</button>
						</>
					}
				>
					<div className="cols2 budgets">
						{(budgets.length ? budgets : data.budgets).map((x) => {
							const amount = units(x.amount, code),
								spent = spentOn(x);
							return (
								<button
									type="button"
									className="plain goalLine"
									key={x.id}
									onClick={() => c.lifeEdit(x)}
								>
									<Emoji>{emoji(x.category || x.title, "💳")}</Emoji>
									<span>
										<span>
											<b>{x.category || x.title}</b>
											<Chip tone={spent > amount ? "sand" : "sage"}>
												{spent > amount
													? `${format(spent - amount)} over`
													: `${format(amount - spent)} left`}
											</Chip>
										</span>
										<Track
											label={x.title}
											value={Number(spent)}
											max={Number(amount)}
											over={spent > amount}
										/>
									</span>
								</button>
							);
						})}
						{!data.budgets.length &&
							Array.from(data.categories, ([k, n]) => (
								<div className="goalLine" key={k}>
									<Emoji>{emoji(k, "💳")}</Emoji>
									<span>
										<span>
											<b>{k || "Uncategorized"}</b>
											<span>{format(n)}</span>
										</span>
										<Track
											label={k || "Uncategorized"}
											value={Number(n)}
											max={Number(data.expense)}
										/>
									</span>
								</div>
							))}
					</div>
					{!data.budgets.length && (
						<p>
							{data.categories.size
								? "This is where your money went. Add a budget to set limits."
								: "Add a budget to see what’s left in each category."}
						</p>
					)}
					{over && (
						<div className="soft">
							<Emoji>🌱</Emoji>
							<span>
								<b>
									{over.category || over.title} is{" "}
									{format(spentOn(over) - units(over.amount, code))} over
								</b>
								<small>It happens - next month starts fresh.</small>
							</span>
						</div>
					)}
				</Card>
				<Card
					title="Bills"
					right={
						<>
							<small>{format(toPay)} to pay</small>
							<button
								type="button"
								className="plain"
								aria-label="Add bill"
								onClick={() => create(c, "bill", { date: d })}
							>
								<Plus />
							</button>
						</>
					}
				>
					<BillList c={c} a={d} b={next} unpaid />
					{annual > 0n && (
						<small>
							Subscriptions come to {format((annual + 6n) / 12n)} a month
						</small>
					)}
				</Card>
			</div>
			{goals.length > 0 && (
				<Card
					title="Saving for"
					right={<small>{format(data.saved)} saved this month</small>}
				>
					<div className="cols2">
						{goals.map((x) => {
							const now = sum(of("contribution").filter((y) => y.saving === x.id));
							return (
								<button
									type="button"
									className="plain goalLine"
									key={x.id}
									onClick={() => set("Savings")}
								>
									<Emoji>{emoji(x.title, "💰")}</Emoji>
									<span>
										<span>
											<b>{x.title}</b>
											<span>{ratio(now, units(x.amount, code))}</span>
										</span>
										<Track
											label={x.title}
											value={Number(now)}
											max={Number(units(x.amount, code))}
										/>
										<small>
											{format(now)} of {format(units(x.amount, code))} saved
										</small>
									</span>
								</button>
							);
						})}
					</div>
				</Card>
			)}
		</>
	);
	const weekStart = (new Date(`${d}T00:00:00Z`).getUTCDay() - c.start + 7) % 7;
	const calendar = (
		<Card
			title={monthName(d)}
			right={
				<div className="chips">
					<Chip line>Spending</Chip>
					<Chip tone="rose">Bill</Chip>
					<Chip tone="sage">Money in</Chip>
				</div>
			}
		>
			<div className="spendGrid">
				{dates(add(d, -weekStart), add(d, 6 - weekStart)).map((s) => (
					<h2 className="cap" key={s}>
						{dayName(s)}
					</h2>
				))}
				{dates(d, next).map((s) => {
					const spent = sum(
						data.entries.filter((x) => x.date === s && x.flow !== "Income"),
					);
					return (
						<div
							key={s}
							data-now={s === c.today || undefined}
							data-later={s > c.today || undefined}
							style={s === d ? { gridColumnStart: weekStart + 1 } : undefined}
						>
							<div className="cardHead">
								<b>{+s.slice(8)}</b>
								{spent > 0n && <small>{format(spent)}</small>}
							</div>
							{data.entries
								.filter((x) => x.date === s)
								.map((x) => (
									<button
										type="button"
										className={`plain spend ${x.kind === "payment" ? "rose" : x.flow === "Income" ? "sage" : ""}`}
										key={x.id}
										title={`${x.title} · ${format(units(x.amount, code))}`}
										onClick={() => c.lifeEdit(x)}
									>
										{x.kind === "payment" && "✓ "}
										{x.title}
									</button>
								))}
							{due
								.filter((y) => y.date === s)
								.map((y) => (
									<button
										type="button"
										className="plain spend rose"
										key={y.bill.id}
										title={`Bill · ${y.bill.title}`}
										onClick={() => c.lifeEdit(y.bill)}
									>
										{y.bill.title}
									</button>
								))}
						</div>
					);
				})}
			</div>
		</Card>
	);
	if (view === "Debts")
		return <Debts c={c} close={() => set("Overview")} />;
	return (
		<>
			<Head
				title="Money"
				sub="What came in, what went out, what’s left - and what you’re saving for."
				right={newButton("transaction")}
			/>
			<div className="toolbar">
				<div className="bar">
					<Stepper
						label={monthYear(d)}
						prev={() => pick(month(d, -1))}
						next={() => pick(month(d, 1))}
					>
						<Pick
							label="Money month"
							type="month"
							value={d.slice(0, 7)}
							change={(v) => pick(`${v}-01`)}
						/>
					</Stepper>
					{!inMonth && (
						<button
							type="button"
							className="pill"
							onClick={() => pick(month(c.today))}
						>
							This month
						</button>
					)}
				</div>
				<Seg
					label="Money views"
					options={[
						"Overview",
						"Spending",
						"Transactions",
						"Budgets",
						"Savings",
						"Bills",
						"Subscriptions",
						"Debts",
						"CSV import",
					]}
					value={view}
					change={set}
				/>
			</div>
			{view === "Overview" && overview}
			{view === "Spending" && calendar}
			{!["Overview", "Spending"].includes(view) && (
				<Card
					title={view}
					right={
						view === "Budgets"
							? newButton("budget")
							: view === "Savings"
								? newButton("saving")
								: view === "Bills"
									? newButton("bill")
									: view === "Subscriptions"
										? newButton("subscription")
										: undefined
					}
				>
			{view === "Transactions" && (
				<>
					{!data.entries.length && <p>No transactions this month.</p>}
					{ordered(data.entries).map((x) =>
						line(x, x.kind === "payment" ? "Bill payment" : ""),
					)}
				</>
			)}
			{view === "Budgets" && (
				<>
					<p>
						Overall budget takes precedence. Otherwise the monthly limit is the
						sum of category budgets.
					</p>
					{data.budgets.map((x) => {
						const amount = units(x.amount, code),
							spent = x.category
								? data.categories.get(x.category) || 0n
								: data.expense;
						return (
							<article key={x.id} className="lifeSection">
								{line(x, x.category || "Overall")}
								<Track
									label={x.title}
									value={Number(spent)}
									max={Number(amount)}
									over={spent > amount}
								/>
								<span className={spent > amount ? "negative" : ""}>
									{format(spent)} spent · {ratio(spent, amount)} used ·{" "}
									{spent > amount
										? `Over by ${format(spent - amount)}`
										: `${format(amount - spent)} remaining`}
								</span>
							</article>
						);
					})}
					<h2 className="cap">Budget history</h2>
					{!of("budget").length && <p>No budgets yet.</p>}
					{ordered(of("budget")).map((x) => {
						const m = monthly(c.life, code, x.date);
						return line(
							x,
							`Spent ${format(x.category ? m.categories.get(x.category) || 0n : m.expense)}`,
						);
					})}
				</>
			)}
			{view === "Savings" && (
				<>
					<p>Contributions track progress separately from expenses.</p>
					{of("saving").map((x) => {
						const contributions = ordered(
								of("contribution").filter((y) => y.saving === x.id),
							),
							current = sum(contributions),
							target = units(x.amount, code);
						return (
							<article className="lifeSection" key={x.id}>
								{line(x, "Target date")}
								<Track
									label={x.title}
									value={Number(current)}
									max={Number(target)}
								/>
								<p>
									{format(current)} saved · {ratio(current, target)}
								</p>
								<button
									type="button"
									onClick={() =>
										create(c, "contribution", { title: x.title, saving: x.id })
									}
								>
									Add contribution
								</button>
								{contributions.map((y) => line(y))}
							</article>
						);
					})}
				</>
			)}
			{view === "Bills" && (
				<>
					<h2 className="cap">Due this month</h2>
					<BillList c={c} a={d} b={next} />
					<h2 className="cap">Bill schedules</h2>
					{ordered(of("bill")).map((x) => line(x, x.cycle))}
					<h2 className="cap">Payment history</h2>
					<small>
						Each payment is one expense. Change its status to Voided to reverse
						it.
					</small>
					{ordered(of("payment")).map((x) => line(x, `Due ${x.due}`))}
				</>
			)}
			{view === "Subscriptions" && (
				<>
					<p>
						Monthly equivalent {format((annual + 6n) / 12n)} · Annual{" "}
						{format(annual)}. Estimates are separate from actual spending.
					</p>
					{subs.map((x) => {
						const eq = equivalents(x),
							due = occurrences(
								x,
								c.today,
								add([x.date, c.today].sort()[1], 367),
							)[0];
						return (
							<article className="lifeSection" key={x.id}>
								{line(x, x.cycle)}
								<p>
									{due && `Next ${due} · `}
									{format(eq.monthly)} monthly · {format(eq.annual)} annually
								</p>
							</article>
						);
					})}
				</>
			)}
			{view === "CSV import" && <ImportCSV c={c} />}
				</Card>
			)}
		</>
	);
}
