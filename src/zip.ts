// Minimal ZIP reader and writer (no compression), so a backup opens anywhere.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c;
});
function crc(bytes: Uint8Array) {
	let c = 0xffffffff;
	for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}
const load = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
export async function pack(entries: { name: string; blob: Blob }[]) {
	if (
		entries.length > 65000 ||
		entries.reduce((n, e) => n + e.blob.size + 1000, 0) > 4e9
	)
		throw Error("There is too much here for one backup file.");
	const now = new Date();
	const time =
		(now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
	const date =
		((now.getFullYear() - 1980) << 9) |
		((now.getMonth() + 1) << 5) |
		now.getDate();
	const body: BlobPart[] = [],
		index: BlobPart[] = [];
	let offset = 0,
		indexSize = 0;
	for (const { name, blob } of entries) {
		const label = new TextEncoder().encode(name),
			sum = crc(await load(blob));
		const header = (central: boolean) => {
			const size = central ? 46 : 30;
			const bytes = new Uint8Array(size + label.length),
				v = new DataView(bytes.buffer);
			v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
			let at = 4;
			// version made by (central only), version needed, UTF-8 names, stored
			for (const n of central ? [20, 20, 0x800, 0] : [20, 0x800, 0]) {
				v.setUint16(at, n, true);
				at += 2;
			}
			v.setUint16(at, time, true);
			v.setUint16(at + 2, date, true);
			v.setUint32(at + 4, sum, true);
			v.setUint32(at + 8, blob.size, true);
			v.setUint32(at + 12, blob.size, true);
			v.setUint16(at + 16, label.length, true);
			if (central) v.setUint32(42, offset, true);
			bytes.set(label, size);
			return bytes;
		};
		const local = header(false),
			central = header(true);
		body.push(local, blob);
		index.push(central);
		offset += local.length + blob.size;
		indexSize += central.length;
	}
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, entries.length, true);
	end.setUint16(10, entries.length, true);
	end.setUint32(12, indexSize, true);
	end.setUint32(16, offset, true);
	return new Blob([...body, ...index, end.buffer], { type: "application/zip" });
}
export async function unpack(zip: Blob) {
	const bad = () =>
		Error("This isn’t a complete Play backup. Choose the original file.");
	const tail = await load(zip.slice(-22));
	const end = new DataView(tail.buffer);
	if (tail.length < 22 || end.getUint32(0, true) !== 0x06054b50) throw bad();
	const size = end.getUint32(12, true),
		from = end.getUint32(16, true);
	if (from + size + 22 !== zip.size) throw bad();
	const index = await load(zip.slice(from, from + size)),
		v = new DataView(index.buffer);
	const files = new Map<string, () => Promise<Blob>>();
	try {
		for (let at = 0; at < size; ) {
			if (v.getUint32(at, true) !== 0x02014b50 || v.getUint16(at + 10, true))
				throw bad();
			const sum = v.getUint32(at + 16, true),
				length = v.getUint32(at + 24, true),
				label = v.getUint16(at + 28, true),
				start = v.getUint32(at + 42, true) + 30 + label;
			const next =
				at + 46 + label + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
			const name = new TextDecoder().decode(
				index.subarray(at + 46, at + 46 + label),
			);
			files.set(name, async () => {
				const blob = zip.slice(start, start + length);
				if (crc(await load(blob)) !== sum) throw bad();
				return blob;
			});
			at = next;
		}
	} catch {
		throw bad();
	}
	return files;
}
