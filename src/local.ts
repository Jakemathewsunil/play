import { describe, verify, type Objects } from "./files";
import { merge } from "./merge";
import Dexie, { type Table } from "dexie";
export type Row = { id: string; value: string | null; version: number };
type Edit = Row & { key: string; seq?: number; base?: string | null };
type Result = {
	changes: Row[];
	ack: null | { version: number; value: string | null; conflict: boolean };
};
export type Transfer = (
	cursor: number,
	mutation: Edit | null,
) => Promise<Result>;
export class Local extends Dexie {
	declare bytes: Table<{ id: string; blob: Blob }, string>;
	declare garbage: Table<{ id: string }, string>;
	declare rows: Table<Row, string>;
	declare queue: Table<Edit, number>;
	declare clashes: Table<Row, string>;
	declare meta: Table<{ id: string; value: number }, string>;
	constructor(name: string) {
		super(name);
		this.version(1).stores({
			rows: "id",
			queue: "++seq,&key,id",
			clashes: "id",
			meta: "id",
		});
		this.version(2).stores({ bytes: "id", garbage: "id" });
	}
	async pending() {
		return (await this.queue.count()) + (await this.garbage.count());
	}
	async attach(name: string, blob: Blob) {
		const meta = await describe(name, blob);
		const id = `file/${crypto.randomUUID()}`;
		await this.transaction(
			"rw",
			this.bytes,
			this.rows,
			this.queue,
			async () => {
				await this.bytes.add({ id, blob });
				await this.save(id, JSON.stringify(meta));
			},
		);
		return id;
	}
	async download(row: Row, objects?: Objects) {
		if (!row.value || !row.id.startsWith("file/"))
			throw Error("File unavailable");
		const meta = JSON.parse(row.value);
		const stored = await this.bytes.get(row.id);
		const blob = stored?.blob ?? (await objects?.get(row.id));
		if (!blob) throw Error("Connect to download this file.");
		await verify(blob, meta);
		if (!stored)
			await this.transaction("rw", this.bytes, this.rows, async () => {
				if ((await this.rows.get(row.id))?.value === row.value)
					await this.bytes.put({ id: row.id, blob });
			});
		return blob;
	}
	async save(id: string, value: string | null) {
		await this.transaction("rw", this.rows, this.queue, async () => {
			const old = await this.rows.get(id);
			if ((old?.value ?? null) === value) return;
			const row = { id, value, version: old?.version ?? 0 };
			await this.rows.put(row);
			await this.queue.add({
				...row,
				base: old?.value ?? null,
				key: crypto.randomUUID(),
			});
		});
	}
	async resolve(remote: Row, mine: boolean) {
		await this.transaction("rw", this.tables, async () => {
			const { id } = remote;
			if ((await this.clashes.get(id))?.version !== remote.version)
				throw Error("Conflict changed");
			const local = await this.rows.get(id);
			await this.queue.where({ id }).delete();
			await this.clashes.delete(id);
			await this.rows.put(remote);
			if (mine && local) {
				const copy =
					remote.value === null
						? `${id.split("/")[0]}/${crypto.randomUUID()}`
						: id;
				const value =
					copy !== id &&
					local.value &&
					/^(task|event|habit|routine|project|goal|challenge|area|rating|board|tile|bucket|plan|review|meal|transaction|payment|budget|saving|contribution|bill|subscription|trip|activity|pack|person|contact|meetup|gift|memory|debtor|debt)\//.test(
						id,
					)
						? JSON.stringify({ ...JSON.parse(local.value), id: copy })
						: local.value;
				await this.save(copy, value);
			}
		});
	}
	async sync(send: Transfer, objects?: Objects) {
		let uploadFailed = false;
		for (;;) {
			const blocked = new Set(await this.clashes.toCollection().primaryKeys());
			const edit = await this.queue
				.filter(
					(e) =>
						!blocked.has(e.id) &&
						!(
							uploadFailed &&
							/^(file|task|change|tile|bucket|person|trip|memory)\//.test(e.id)
						),
				)
				.first();
			const cursor = (await this.meta.get("cursor"))?.value ?? 0;
			if (edit?.id.startsWith("file/") && edit.value) {
				try {
					if (!objects) throw Error("Storage unavailable");
					const blob = await this.download(edit);
					await objects.put(edit.id, blob);
					await verify(await objects.get(edit.id), JSON.parse(edit.value));
				} catch {
					uploadFailed = true;
					continue;
				}
			}
			const { changes, ack } = await send(
				cursor,
				edit ? { ...edit, base: undefined } : null,
			);
			if (
				!Array.isArray(changes) ||
				changes.length > 200 ||
				changes.some(
					(r, i) =>
						!Number.isSafeInteger(r.version) ||
						r.version <= (i ? changes[i - 1].version : cursor) ||
						typeof r.id !== "string" ||
						(r.value !== null && typeof r.value !== "string"),
				) ||
				(edit &&
					(!ack ||
						typeof ack.conflict !== "boolean" ||
						!Number.isSafeInteger(ack.version) ||
						(!ack.conflict &&
							(ack.version <= edit.version || ack.value !== edit.value))))
			)
				throw Error("Invalid sync response");
			await this.transaction("rw", this.tables, async () => {
				if (edit && ack && edit.seq && (await this.queue.get(edit.seq))) {
					const { id } = edit;
					if (ack.conflict && id === "recent") {
						const local = await this.rows.get(id);
						const merged = Array.from(
							new Set(
								[local?.value, ack.value].filter(Boolean).join(",").split(","),
							),
						)
							.slice(0, 3)
							.join(",");
						await this.queue.where({ id }).delete();
						await this.rows.put({ id, value: ack.value, version: ack.version });
						await this.save(id, merged);
					} else if (ack.conflict && ack.value !== edit.value) {
						const merged = merge(
							id,
							edit.base,
							(await this.rows.get(id))?.value,
							ack.value,
						);
						if (merged) {
							await this.queue.where({ id }).delete();
							await this.rows.put({
								id,
								value: ack.value,
								version: ack.version,
							});
							await this.save(id, merged);
						} else {
							await this.meta.put({ id: "cursor", value: 0 });
							await this.clashes.put({
								id,
								value: ack.value,
								version: ack.version,
							});
						}
					} else {
						if (id.startsWith("file/") && edit.value === null) {
							await this.bytes.delete(id);
							await this.garbage.put({ id });
						}
						await this.queue.delete(edit.seq);
						const next = await this.queue.where({ id }).first();
						if (next?.seq)
							await this.queue.update(next.seq, { version: ack.version });
						await this.rows.update(id, { version: ack.version });
					}
				}
				for (const row of changes) {
					if (await this.queue.where({ id: row.id }).count()) {
						const conflict = await this.clashes.get(row.id);
						if (conflict && row.version > conflict.version)
							await this.clashes.put(row);
						continue;
					}
					if (((await this.rows.get(row.id))?.version ?? 0) < row.version) {
						await this.rows.put(row);
						if (!row.value && row.id.startsWith("file/"))
							await this.bytes.delete(row.id);
					}
				}
				if (changes.length && !ack?.conflict)
					await this.meta.put({
						id: "cursor",
						value: Math.max(
							changes[changes.length - 1].version,
							(await this.meta.get("cursor"))?.value ?? 0,
						),
					});
			});
			if (!edit && changes.length < 200) break;
		}
		for (const { id } of await this.garbage.toArray()) {
			if (!objects) throw Error("Storage unavailable");
			await objects.remove(id);
			await this.garbage.delete(id);
		}
		if (uploadFailed) throw Error("Attachment upload pending");
		await this.meta.put({ id: "confirmed", value: Date.now() });
	}
	async confirmed() {
		return Boolean((await this.meta.get("confirmed"))?.value);
	}
}
