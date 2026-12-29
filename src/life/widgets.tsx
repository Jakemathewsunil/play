import type { Context } from "../work";
import { add } from "../product";
import { currency, dailyMeals, rows } from "./model";
import { monthly } from "./money";
import { Emoji, cash, emoji, short } from "../ui";
import { calendar } from "./calendar";
import { BillList, Metrics } from "./finance";
export function LifestyleWidget({ c, name }: { c: Context; name: string }) {
	const end = add(c.today, 30);
	if (name === "Bills") return <BillList c={c} a={c.today} b={end} unpaid />;
	if (name === "Money") {
		const code = currency(c),
			m = monthly(c.life, code, c.today);
		return (
			<Metrics
				values={{
					Income: cash(m.income, code),
					Expenses: cash(m.expense, code),
					"Net cash flow": cash(m.net, code),
				}}
			/>
		);
	}
	const entries =
		name === "Meals"
			? dailyMeals(c, c.today).map((x) => ({
					x,
					label: `${x.slot} · ${x.title}`,
				}))
			: name === "Trips"
				? rows(c, "trip")
						.filter((x) => x.status !== "Cancelled" && x.end >= c.today)
						.sort((a, b) => a.date.localeCompare(b.date))
						.map((x) => ({ x, label: `${short(x.date)} · ${x.title}` }))
				: calendar(c, c.today, end)
						.filter((t) => t.label.startsWith("Birthday · "))
						.map(({ x, date }) => ({ x, label: `${short(date)} · ${x.title}` }));
	return entries.length ? (
		entries.map(({ x, label }) => (
			<button
				type="button"
				className="plain line"
				key={x.id}
				onClick={() => c.lifeEdit(x)}
			>
				<Emoji>{emoji(x.title, name === "Meals" ? "🍽️" : "✨")}</Emoji>
				<b>{label}</b>
			</button>
		))
	) : (
		<p>
			{name === "Meals"
				? "No meals planned today."
				: name === "Trips"
					? "No upcoming trips."
					: "No birthdays in the next 30 days."}
		</p>
	);
}
