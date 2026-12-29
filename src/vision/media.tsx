import { useEffect, useRef, useState } from "react";
import type { Context } from "../work";
import { describe } from "../files";
async function resize(blob: Blob, limit: number) {
	const bitmap = await createImageBitmap(blob);
	try {
		const ratio = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
		canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
		const ctx = canvas.getContext("2d");
		if (!ctx) throw Error("Image conversion unavailable.");
		ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const small = await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(b) => (b ? resolve(b) : reject(Error("Choose a smaller image."))),
				"image/webp",
				0.86,
			),
		);
		return { blob: small, ratio: bitmap.height / bitmap.width };
	} finally {
		bitmap.close();
	}
}
/** Checks, shrinks and stores a picture as a private file. */
export async function attachImage(c: Context, file: File, limit = 1920) {
	if (!file.type.startsWith("image/")) throw Error("Choose a JPEG, PNG or WebP.");
	await describe(file.name, file);
	const { blob, ratio } = await resize(file, limit);
	const name =
		file.name.slice(0, 140).replace(/\.[^.]+$/, "") +
		(blob.type === "image/webp" ? ".webp" : ".png");
	return { id: await c.db.attach(name, blob), ratio };
}
export function Upload({
	c,
	label,
	onAdd,
	busy,
}: {
	c: Context;
	label: string;
	onAdd: (id: string) => void;
	busy: (v: boolean) => void;
}) {
	const [error, set] = useState("");
	return (
		<>
			<label>
				{label}
				<input
					type="file"
					accept="image/webp,image/png,image/jpeg"
					onChange={async (e) => {
						const input = e.target,
							file = input.files?.[0];
						if (!file) return;
						busy(true);
						set("");
						try {
							onAdd((await attachImage(c, file)).id);
						} catch (e) {
							set((e as Error).message);
						} finally {
							input.value = "";
							busy(false);
						}
					}}
				/>
			</label>
			{error && <p role="alert">{error}</p>}
		</>
	);
}
export function Photo({
	c,
	id,
	alt,
	full = false,
}: {
	c: Context;
	id: string;
	alt: string;
	full?: boolean;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [src, set] = useState(""),
		[error, fail] = useState(false),
		[attempt, retry] = useState(0);
	const value = c.values.get(id),
		db = c.db,
		objects = c.objects;
	useEffect(() => {
		const el = ref.current;
		if (el) el.dataset.attempt = String(attempt);
		if (!el) return;
		let active = true,
			url = "";
		set("");
		fail(false);
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((t) => t.isIntersecting)) return;
				observer.disconnect();
				void (async () => {
					try {
						if (!value) throw Error();
						const blob = await db.download({ id, value, version: 0 }, objects);
						const thumb = full ? blob : (await resize(blob, 480)).blob;
						if (active) {
							url = URL.createObjectURL(thumb);
							set(url);
						}
					} catch {
						if (active) fail(true);
					}
				})();
			},
			{ rootMargin: "150px" },
		);
		observer.observe(el);
		return () => {
			active = false;
			observer.disconnect();
			if (url) URL.revokeObjectURL(url);
		};
	}, [id, value, db, objects, full, attempt]);
	return (
		<div ref={ref} className="photo">
			{src ? (
				<img draggable={false} loading="lazy" alt={alt} src={src} />
			) : error ? (
				<button type="button" onClick={() => retry(attempt + 1)}>
					Image unavailable · Retry
				</button>
			) : (
				<small>Loading image…</small>
			)}
		</div>
	);
}
