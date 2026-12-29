import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Trash2 } from "lucide-react";
import type { Local, Row } from "./local";
import type { Metadata, Objects } from "./files";
const size = (bytes: number) =>
	bytes >= 1048576
		? `${(bytes / 1048576).toFixed(1)} MiB`
		: `${Math.ceil(bytes / 1024)} KiB`;
export function Storage({
	db,
	objects,
	rows,
}: {
	db: Local;
	objects?: Objects;
	rows: Row[];
}) {
	const [error, report] = useState("");
	const [busy, lock] = useState(false);
	const [estimate, update] = useState<StorageEstimate>({});
	const [persistent, set] = useState(false);
	const local = useLiveQuery(() => db.bytes.toCollection().primaryKeys(), [db]);
	const pending = useLiveQuery(() => db.queue.orderBy("id").keys(), [db]);
	useEffect(() => {
		if (!busy) {
			navigator.storage
				?.estimate?.()
				.then(update)
				.catch(() => {});
			navigator.storage
				?.persisted?.()
				.then(set)
				.catch(() => {});
		}
	}, [busy]);
	const files = rows
		.filter((r) => r.id.startsWith("file/") && r.value)
		.map((row) => ({ row, meta: JSON.parse(row.value ?? "{}") as Metadata }));
	const total = files.reduce((n, f) => n + f.meta.size, 0);
	async function act(task: () => Promise<unknown>) {
		lock(true);
		report("");
		try {
			await task();
		} catch (e) {
			report(
				e instanceof Error
					? e.message
					: "Transfer failed. Check storage and try again.",
			);
		} finally {
			lock(false);
		}
	}
	return (
		<section className="card">
			<section>
				<h2>Device storage</h2>
				{estimate.quota && estimate.usage !== undefined ? (
					<>
						<p>
							{size(estimate.usage)} of {size(estimate.quota)} used by this site
						</p>
						<meter
							aria-label="Browser storage used"
							value={estimate.usage}
							max={estimate.quota}
						/>
						{estimate.usage > estimate.quota * 0.8 && (
							<p role="alert">
								Low space. Sync pending changes before freeing device storage.
							</p>
						)}
					</>
				) : (
					<p>Browser usage estimate unavailable.</p>
				)}
				<p>
					{persistent
						? "Persistent storage granted."
						: "Your browser may evict local data."}{" "}
					Clearing site data can erase unsynced changes.
				</p>
				{!persistent && navigator.storage?.persist && (
					<button
						type="button"
						onClick={() =>
							act(async () => {
								if (!(await navigator.storage.persist()))
									report(
										"Browser declined persistent storage. Keep this device synced.",
									);
							})
						}
					>
						Request persistent storage
					</button>
				)}
			</section>
			<h2>Private files · {size(total)}</h2>
			{total >= 800000000 && (
				<p role="alert">
					Files are approaching the 1 GB free storage limit. Check all bucket
					usage before adding more.
				</p>
			)}
			<label>
				Add a file
				<input
					type="file"
					disabled={busy}
					accept="image/jpeg,image/webp,image/png,application/pdf"
					onChange={(e) => {
						const file = e.target.files?.[0];
						e.target.value = "";
						if (file) void act(() => db.attach(file.name, file));
					}}
				/>
			</label>
			<p>
				JPEG, PNG, WebP or PDF up to 10 MiB. Download a file once to keep it
				available offline on this device.
			</p>
			{busy && <p role="status">Working…</p>}
			{error && <p role="alert">{error}</p>}
			{files.length === 0 && <p>No private files yet.</p>}
			{files.map(({ row, meta }) => (
				<div className="row organize" key={row.id}>
					<div className="filename">
						{meta.name}
						<small>
							{size(meta.size)} ·{" "}
							{pending?.includes(row.id)
								? "Local only"
								: local?.includes(row.id)
									? "Available offline"
									: "Cloud only"}
						</small>
					</div>
					<div>
						<button
							type="button"
							aria-label={`Download ${meta.name}`}
							disabled={busy}
							onClick={() =>
								act(async () => {
									const blob = await db.download(row, objects);
									const link = document.createElement("a");
									link.href = URL.createObjectURL(blob);
									link.download = meta.name;
									link.click();
									setTimeout(() => URL.revokeObjectURL(link.href), 30000);
								})
							}
						>
							<Download />
						</button>
						<button
							type="button"
							disabled={busy}
							aria-label={`Delete ${meta.name}`}
							onClick={() => {
								if (
									rows.some(
										(y) =>
											y.value &&
											/^(task|change|tile|bucket|person|trip|memory|page|revision)\//.test(
												y.id,
											) &&
											y.value.includes(row.id),
									) &&
									!confirm("This file is linked. Delete it from all views?")
								)
									return;
								if (confirm(`Delete ${meta.name} on all synced devices?`))
									void act(() => db.save(row.id, null));
							}}
						>
							<Trash2 />
						</button>
					</div>
				</div>
			))}
		</section>
	);
}
