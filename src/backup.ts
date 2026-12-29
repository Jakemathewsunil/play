import { type Metadata, type Objects, verify } from "./files";
import { type Page, validParent } from "./knowledge/model";
import type { Local, Row } from "./local";
import { pack, unpack } from "./zip";

export type Backup = {
	created: string;
	rows: Map<string, string>;
	blobs: Map<string, Blob>;
	/** Files the backup lists but does not contain. */
	absent: number;
};
const uuid =
	"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const setting = /^(currency|clock|week|zone|order|dashboard|nav\/[A-Za-z ]+)$/;
const daily = new RegExp(
	`^(change|log|check|payment)/${uuid}/\\d{4}-\\d{2}-\\d{2}$`,
);
const record = new RegExp(
	`^(file|category|task|project|event|habit|routine|goal|challenge|area|rating|board|tile|bucket|plan|review|meal|transaction|budget|saving|contribution|bill|subscription|trip|activity|pack|person|contact|meetup|gift|memory|debtor|debt|skill|skillLog|page|revision)/${uuid}$`,
);
const known = (id: string) =>
	setting.test(id) || daily.test(id) || record.test(id);
/** The cloud keeps these exactly as first written. */
const frozen = /^(file|revision|skillLog)\//;
const plain = (id: string) =>
	setting.test(id) || /^(category|log|check)\//.test(id);

export async function createBackup(db: Local, objects?: Objects) {
	const rows = (await db.rows.toArray()).filter(
		(r): r is Row & { value: string } => r.value !== null && known(r.id),
	);
	const entries: { name: string; blob: Blob }[] = [];
	const files: Record<string, string> = {};
	const missed: string[] = [];
	for (const row of rows.filter((r) => r.id.startsWith("file/"))) {
		const meta: Metadata = JSON.parse(row.value);
		try {
			const blob =
				(await db.bytes.get(row.id))?.blob ?? (await objects?.get(row.id));
			if (!blob) throw Error("Unavailable");
			await verify(blob, meta);
			const name = `files/${row.id.slice(5, 13)}-${meta.name.replace(/[<>:"|?*]/g, "_")}`;
			files[row.id] = entries.some((e) => e.name === name)
				? `files/${row.id.slice(5)}`
				: name;
			entries.push({ name: files[row.id], blob });
		} catch {
			missed.push(meta.name);
		}
	}
	const text = JSON.stringify({
		app: "Play",
		format: 1,
		created: new Date().toISOString(),
		files,
		rows: Object.fromEntries(rows.map((r) => [r.id, r.value])),
	});
	const blob = await pack([
		{ name: "play.json", blob: new Blob([text]) },
		...entries,
	]);
	// Prove the file can be read back before calling it a backup.
	const check = await openBackup(blob);
	if (check.blobs.size !== entries.length || check.absent !== missed.length)
		throw Error("The backup didn’t pass its check. Try again.");
	return {
		blob,
		missed,
		records: rows.length - entries.length - missed.length,
		files: entries.length,
	};
}

export async function openBackup(file: Blob): Promise<Backup> {
	const bad = () =>
		Error("This isn’t a complete Play backup. Choose the original file.");
	const zip = await unpack(file);
	const main = await zip.get("play.json")?.();
	if (!main) throw bad();
	const rows = new Map<string, string>(),
		blobs = new Map<string, Blob>();
	let created: string,
		paths: Record<string, string>;
	try {
		const data = JSON.parse(await main.text());
		if (data.app !== "Play" || data.format !== 1) throw bad();
		created = new Date(data.created).toISOString();
		paths = data.files;
		for (const [id, value] of Object.entries(data.rows)) {
			if (!known(id) || typeof value !== "string") throw bad();
			if (!plain(id)) {
				const x = JSON.parse(value);
				if (!x || typeof x !== "object") throw bad();
				if (!/^(file|change)\//.test(id) && x.id !== id) {
					if (typeof x.id !== "string") throw bad();
					rows.set(id, JSON.stringify({ ...x, id }));
					continue;
				}
			}
			rows.set(id, value);
		}
	} catch {
		throw bad();
	}
	let absent = 0;
	for (const [id, value] of rows) {
		if (!id.startsWith("file/")) continue;
		const meta: Metadata = JSON.parse(value);
		const blob = await zip.get(paths?.[id])?.();
		if (!blob) {
			absent++;
			rows.delete(id);
			continue;
		}
		await verify(blob, meta);
		blobs.set(id, blob.slice(0, blob.size, meta.type));
	}
	return { created, rows, blobs, absent };
}

/** A deleted id can never be used again in the cloud, so a restored record
 * moves to the next id. Counting up keeps a second restore from duplicating it. */
const successor = (id: string) =>
	((Number.parseInt(id.slice(0, 8), 16) + 1) >>> 0)
		.toString(16)
		.padStart(8, "0") + id.slice(8);

/** Records the app allows only one of. */
function unique(id: string, value: string) {
	if (!/^(budget|transaction|plan|rating)\//.test(id)) return "";
	const x = JSON.parse(value);
	if (x.kind === "budget")
		return ["budget", x.currency, x.date.slice(0, 7), x.category].join("|");
	if (x.kind === "plan") return `plan|${x.year}`;
	if (x.kind === "rating") return `rating|${x.area}|${x.date}`;
	return x.reference ? `transaction|${x.reference}` : "";
}

export type Write = { id: string; value: string; source?: string };
/** Works out what a restore would do, without touching anything. */
export function planRestore(backup: Backup, current: Row[]) {
	const now = new Map(current.map((r) => [r.id, r.value]));
	const moved = new Map<string, string>();
	for (const id of backup.rows.keys()) {
		if (!record.test(id)) continue;
		const [kind, old] = id.split("/");
		let next = old;
		while (now.get(`${kind}/${next}`) === null) next = successor(next);
		if (next !== old) moved.set(old, next);
	}
	const pattern = new RegExp(uuid, "g");
	const relink = (s: string) =>
		moved.size ? s.replace(pattern, (x) => moved.get(x) ?? x) : s;
	const taken = new Set<string>();
	for (const [id, value] of now) if (value) taken.add(unique(id, value));
	taken.delete("");
	const missing: Write[] = [],
		changed: Write[] = [],
		links: Write[] = [];
	let same = 0;
	for (const [source, raw] of backup.rows) {
		const id = relink(source),
			value = relink(raw),
			here = now.get(id);
		const trashed =
			id.startsWith("page/") &&
			!!here &&
			JSON.parse(here).deleted &&
			!JSON.parse(value).deleted;
		if (here == null) {
			if (!taken.has(unique(id, value))) missing.push({ id, value, source });
		} else if (here === value || here === raw || frozen.test(id)) same++;
		else if (trashed) missing.push({ id, value, source });
		// Never re-delete a page that is in use now.
		else if (
			id.startsWith("page/") &&
			JSON.parse(value).deleted &&
			!JSON.parse(here).deleted
		)
			same++;
		else changed.push({ id, value, source });
	}
	// Point surviving records at the new ids of whatever came back.
	for (const [id, value] of now) {
		if (!value || frozen.test(id) || daily.test(id) || plain(id)) continue;
		const next = relink(value);
		if (next !== value) links.push({ id, value: next });
	}
	return { missing, changed, links, same };
}

/** Parents before children, and never a loop or a deleted parent. */
function tree(writes: Write[], now: Map<string, string | null>) {
	const incoming = new Map(
		writes
			.filter((w) => w.id.startsWith("page/"))
			.map((w) => [w.id, JSON.parse(w.value) as Page]),
	);
	const live = new Map<string, Page>();
	for (const [id, value] of now)
		if (value && id.startsWith("page/")) live.set(id, JSON.parse(value));
	const out: Write[] = [],
		seen = new Set<string>();
	const visit = (id: string) => {
		const page = incoming.get(id);
		if (!page || seen.has(id)) return;
		seen.add(id);
		visit(page.parent);
		const next = { ...page };
		live.set(id, next);
		if (!validParent([...live.values()], id, next.parent)) next.parent = "";
		out.push({ id, value: JSON.stringify(next) });
	};
	for (const id of incoming.keys()) visit(id);
	return [...writes.filter((w) => !w.id.startsWith("page/")), ...out];
}

export async function restoreBackup(db: Local, backup: Backup, undo: boolean) {
	return db.transaction("rw", [db.rows, db.queue, db.bytes, db.clashes], async () => {
		if (await db.clashes.count())
			throw Error("Settle the sync conflicts in Synchronization first.");
		const current = await db.rows.toArray();
		const { missing, changed, links } = planRestore(backup, current);
		const chosen = [...missing, ...(undo ? changed : [])];
		const replaced = new Set(chosen.map((w) => w.id));
		const writes = [...links.filter((w) => !replaced.has(w.id)), ...chosen];
		const first = (w: Write) => (w.id.startsWith("file/") ? 0 : 1);
		for (const { id, value, source } of tree(
			writes,
			new Map(current.map((r) => [r.id, r.value])),
		).sort((a, b) => first(a) - first(b))) {
			const blob = source && backup.blobs.get(source);
			if (blob) await db.bytes.put({ id, blob });
			await db.save(id, value);
		}
		return chosen.length;
	});
}
