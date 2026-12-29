import { useState } from "react";
import { Download } from "lucide-react";
import {
	type Backup,
	createBackup,
	openBackup,
	planRestore,
	restoreBackup,
} from "./backup";
import type { Objects } from "./files";
import type { Local, Row } from "./local";
const when = (s: string) =>
	new Date(s).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export function Keep({
	db,
	objects,
	rows,
}: {
	db: Local;
	objects?: Objects;
	rows: Row[];
}) {
	const [busy, lock] = useState("");
	const [error, fail] = useState("");
	const [message, say] = useState("");
	const [last, mark] = useState(() => localStorage.getItem("play.backup"));
	const [backup, open] = useState<Backup>();
	const plan = backup && planRestore(backup, rows);
	async function act(label: string, task: () => Promise<void>) {
		lock(label);
		fail("");
		say("");
		try {
			await task();
		} catch (e) {
			fail((e as Error).message || "That didn’t work. Try again.");
		} finally {
			lock("");
		}
	}
	const download = () =>
		act("Collecting your records and photos…", async () => {
			const result = await createBackup(db, objects);
			const now = new Date();
			const link = document.createElement("a");
			link.href = URL.createObjectURL(result.blob);
			link.download = `Play-backup-${now.toLocaleDateString("sv-SE")}.zip`;
			link.click();
			setTimeout(() => URL.revokeObjectURL(link.href), 60000);
			const saved = `${count(result.records, "record")} and ${count(result.files, "file")}`;
			if (result.missed.length) {
				fail(
					`This backup is missing ${count(result.missed.length, "file")}: ${result.missed.slice(0, 5).join(", ")}${result.missed.length > 5 ? "…" : ""}. Connect to the internet and download it again.`,
				);
				say(`Backed up ${saved}.`);
				return;
			}
			localStorage.setItem("play.backup", now.toISOString());
			mark(now.toISOString());
			say(`Backed up ${saved}. Keep the file somewhere safe.`);
		});
	const restore = (undo: boolean) =>
		act("Restoring…", async () => {
			if (!backup) return;
			const n = await restoreBackup(db, backup, undo);
			open(undefined);
			say(`Restored ${count(n, "item")}.`);
		});
	return (
		<section className="card">
			<h2>Backup</h2>
			<p>
				Save a copy of everything in Play, with your photos and files, to this
				device.
			</p>
			<div className="bar">
				<button
					type="button"
					className="primary"
					disabled={!!busy}
					onClick={download}
				>
					<Download />
					Download backup
				</button>
				<small>
					{last ? `Last backup here: ${when(last)}` : "No backup made here yet."}
				</small>
			</div>
			<label>
				Restore from a backup
				<input
					type="file"
					accept=".zip,application/zip"
					disabled={!!busy}
					onChange={(e) => {
						const file = e.target.files?.[0];
						e.target.value = "";
						open(undefined);
						if (file)
							void act("Checking the backup…", async () =>
								open(await openBackup(file)),
							);
					}}
				/>
			</label>
			<small>Nothing changes until you confirm.</small>
			{backup && plan && (
				<section aria-label="Restore backup" className="soft restore">
					<h3>Backup from {when(backup.created)}</h3>
					<p>
						{plan.missing.length
							? `${count(plan.missing.length, "item")} can be added back.`
							: "Nothing is missing."}{" "}
						{plan.changed.length > 0 &&
							`${count(plan.changed.length, "item")} changed since this backup.`}
					</p>
					{backup.absent > 0 && (
						<p>
							{count(backup.absent, "file")} could not be included when this
							backup was made.
						</p>
					)}
					<div className="bar">
						<button type="button" onClick={() => open(undefined)}>
							Cancel
						</button>
						{plan.changed.length > 0 && (
							<button
								type="button"
								disabled={!!busy}
								onClick={() => {
									if (
										confirm(
											`Replace ${count(plan.changed.length, "changed item")} with the older version from ${when(backup.created)}? Newer edits to them will be lost.`,
										)
									)
										void restore(true);
								}}
							>
								Restore all, undoing changes
							</button>
						)}
						{plan.missing.length > 0 && (
							<button
								type="button"
								className="primary"
								disabled={!!busy}
								onClick={() => restore(false)}
							>
								Add back missing items
							</button>
						)}
					</div>
				</section>
			)}
			<p role="status">{busy || message}</p>
			{error && <p role="alert">{error}</p>}
		</section>
	);
}
