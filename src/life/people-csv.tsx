import { type ReactNode, useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Download, Upload } from "lucide-react";
import type { Context } from "../work";
import { batch, rows } from "./model";
import { peopleCSV, peoplePrompt, readPeople } from "./people-data";
function Window({
	title,
	close,
	children,
}: {
	title: string;
	close: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	return (
		<dialog ref={ref} aria-label={title} className="csvDialog" onCancel={close}>
			<form onSubmit={(e) => e.preventDefault()}>
				<div className="bar">
					<h2>{title}</h2>
					<button type="button" onClick={close}>
						Close
					</button>
				</div>
				{children}
			</form>
		</dialog>
	);
}
export function PeopleCSV({ c, close }: { c: Context; close: () => void }) {
	const [importing, open] = useState(false),
		[message, say] = useState("");
	const count = rows(c, "person").length;
	if (importing)
		return <ImportPeople key="import" c={c} close={close} back={() => open(false)} />;
	return (
		<Window key="choose" title="CSV import and export" close={close}>
			<p>Do you want to import people from a file, or export the ones in Play?</p>
			<div className="csvChoice">
				<button type="button" onClick={() => open(true)}>
					<Upload />
					Import
				</button>
				<button
					type="button"
					disabled={!count}
					onClick={() => {
						const link = document.createElement("a");
						link.href = URL.createObjectURL(
							new Blob([peopleCSV(c.life)], { type: "text/csv;charset=utf-8" }),
						);
						link.download = `play-people-${c.today}.csv`;
						link.click();
						setTimeout(() => URL.revokeObjectURL(link.href), 30000);
						say(`Exported ${count} ${count === 1 ? "person" : "people"}.`);
					}}
				>
					<Download />
					Export
				</button>
			</div>
			<small>
				{count
					? "Export saves each person's details. Photos, gifts, meetups and memories are not part of the CSV."
					: "There is nobody to export yet."}
			</small>
			<p role="status">{message}</p>
		</Window>
	);
}
function ImportPeople({
	c,
	close,
	back,
}: {
	c: Context;
	close: () => void;
	back: () => void;
}) {
	const [file, set] = useState<{ name: string; text: string } | null>(null),
		[message, say] = useState(""),
		[copied, copy] = useState<"" | "yes" | "failed">(""),
		[over, drag] = useState(false),
		[busy, lock] = useState(false);
	let result: ReturnType<typeof readPeople> | null = null,
		problem = "";
	if (file)
		try {
			result = readPeople(file.text, c.life, c.today);
		} catch (e) {
			problem = (e as Error).message;
		}
	const entries = result?.entries ?? [];
	const valid = entries.flatMap((y) => (y.x ? [y.x] : []));
	const skipped = entries.length - valid.length;
	async function read(f?: File) {
		if (!f || busy) return;
		say("");
		set(null);
		if (f.size > 3000000) return say("Split the CSV into files under 3 MB.");
		try {
			set({ name: f.name, text: await f.text() });
		} catch {
			say("This file could not be read. Choose it again.");
		}
	}
	async function commit() {
		lock(true);
		try {
			await batch(c, valid);
			set(null);
			say(
				`Imported ${valid.length} ${valid.length === 1 ? "person" : "people"}${skipped ? ` · ${skipped} skipped` : ""}.`,
			);
		} catch (e) {
			say((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<Window title="Import people" close={close}>
			<p>
				If your file is not in Play's format yet, copy this prompt and give it to
				an AI together with your file.
			</p>
			<button
				type="button"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(peoplePrompt);
						copy("yes");
					} catch {
						copy("failed");
					}
				}}
			>
				<Copy />
				{copied === "yes" ? "Prompt copied" : "Copy prompt for editing"}
			</button>
			{copied === "failed" && (
				<label>
					Copying was blocked. Select the prompt here and copy it.
					<textarea
						readOnly
						rows={6}
						value={peoplePrompt}
						onFocus={(e) => e.target.select()}
					/>
				</label>
			)}
			<label
				className="csvDrop"
				data-over={over || undefined}
				onDragOver={(e) => {
					e.preventDefault();
					drag(true);
				}}
				onDragLeave={() => drag(false)}
				onDrop={(e) => {
					e.preventDefault();
					drag(false);
					void read(e.dataTransfer.files[0]);
				}}
			>
				<Upload />
				<b>{file ? file.name : "Upload your CSV file"}</b>
				<small>
					{file ? "Click to choose a different file" : "Click to choose it, or drop it here"}
				</small>
				<input
					type="file"
					className="hide"
					aria-label="CSV file"
					accept=".csv,text/csv"
					disabled={busy}
					onChange={(e) => {
						const f = e.target.files?.[0];
						e.target.value = "";
						void read(f);
					}}
				/>
			</label>
			{problem && <p role="alert">{problem}</p>}
			{result && (
				<>
					<h3>
						{valid.length} ready{skipped > 0 && ` · ${skipped} will be skipped`}
					</h3>
					{result.ignored.length > 0 && (
						<p>Columns Play does not use: {result.ignored.join(", ")}</p>
					)}
					<div className="csvRows">
						{entries.map((y) => (
							<p key={y.row}>
								{y.x
									? [
											y.name,
											y.x.category,
											y.x.birthday && `Birthday ${y.x.birthday}`,
											y.x.phone,
											y.x.email,
										]
											.filter(Boolean)
											.join(" · ")
									: `Row ${y.row}${y.name ? ` · ${y.name}` : ""} · Skipped: ${y.error}`}
							</p>
						))}
					</div>
				</>
			)}
			<p role="status">{message}</p>
			<div className="foot">
				<div className="bar">
					<button type="button" disabled={busy} onClick={back}>
						<ArrowLeft />
						Back
					</button>
					<button
						type="button"
						className="primary"
						disabled={!valid.length || busy}
						onClick={commit}
					>
						Import{valid.length > 0 && ` ${valid.length} ${valid.length === 1 ? "person" : "people"}`}
					</button>
				</div>
			</div>
		</Window>
	);
}
