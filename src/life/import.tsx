import { useState } from "react";
import type { Context } from "../work";
import { parseCSV, defaults, preview, columns } from "./csv";
import { currency, batch } from "./model";
export function ImportCSV({ c }: { c: Context }) {
	const [data, set] = useState<string[][]>([]),
		[opt, change] = useState(defaults([])),
		[message, say] = useState(""),
		[busy, lock] = useState(false);
	const entries = preview(data, opt, c.life, currency(c));
	const valid = entries.flatMap((y) => (y.x ? [y.x] : []));
	const duplicates = entries.filter((y) => y.error === "Duplicate").length;
	const report = `${duplicates} duplicates · ${entries.length - valid.length - duplicates} invalid`;
	async function commit() {
		lock(true);
		try {
			await batch(c, valid);
			say(
				`Imported ${valid.length} · ${report}. Edit imported records in Transactions for their dates.`,
			);
			set([]);
		} catch (e) {
			say((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<>
			<h2>Import transactions · {currency(c)}</h2>
			<p>
				Choose a comma-separated file with a header. Dates and amounts are
				required. Without a type column, negative values mean expenses. Missing
				payment methods default to Cash.
			</p>
			<label>
				CSV file
				<input
					type="file"
					accept=".csv,text/csv"
					disabled={busy}
					onChange={async (e) => {
						const f = e.target.files?.[0];
						e.target.value = "";
						if (!f) return;
						set([]);
						say("");
						try {
							if (f.size > 3000000)
								throw Error("Split the CSV into files under 3 MB.");
							const lines = parseCSV(await f.text());
							set(lines);
							change(defaults(lines[0]));
						} catch (e) {
							say((e as Error).message);
						}
					}}
				/>
			</label>
			{data.length > 0 && (
				<>
					<div className="pair">
						{columns.map((name, i) => (
							<label key={name}>
								{name}
								<select
									aria-label={`Map ${name}`}
									value={opt.map[i]}
									onChange={(e) =>
										change({
											...opt,
											map: opt.map.map((n, j) =>
												i === j ? Number(e.target.value) : n,
											),
										})
									}
								>
									<option value="-1">
										{i === 2 ? "Signed amount" : "Unmapped"}
									</option>
									{data[0].map((h, j) => (
										<option value={j} key={h + String(j)}>
											{h}
										</option>
									))}
								</select>
							</label>
						))}
						<label>
							Date format
							<select
								value={opt.format}
								onChange={(e) => change({ ...opt, format: e.target.value })}
							>
								<option>YYYY-MM-DD</option>
								<option>DD/MM/YYYY</option>
								<option>MM/DD/YYYY</option>
							</select>
						</label>
						<label>
							Decimal separator
							<select
								value={opt.separator}
								onChange={(e) => change({ ...opt, separator: e.target.value })}
							>
								<option>.</option>
								<option>,</option>
							</select>
						</label>
						{opt.map[2] >= 0 &&
							(["income", "expense"] as const).map((k) => (
								<label key={k}>
									CSV value for {k}
									<input
										value={opt[k]}
										onChange={(e) => change({ ...opt, [k]: e.target.value })}
									/>
								</label>
							))}
					</div>
					<h3>
						Preview · {valid.length} ready · {report}
					</h3>
					<p>
						Matching references or matching date, amount, type, title and
						merchant are skipped.
					</p>
					<div className="csvRows">
						{entries.map((y) => (
							<p key={y.row}>
								{y.row} ·{" "}
								{y.x
									? [
											y.x.date,
											y.x.title,
											y.x.flow,
											y.x.amount,
											y.x.category,
											y.x.method,
										]
											.filter(Boolean)
											.join(" · ")
									: y.error}
							</p>
						))}
					</div>
					<button
						type="button"
						className="primary"
						disabled={!valid.length || busy}
						onClick={commit}
					>
						Confirm import ({valid.length})
					</button>
				</>
			)}
			<p role="status">{message}</p>
		</>
	);
}
