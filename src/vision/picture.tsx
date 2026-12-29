import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import type { Context } from "../work";
import { attachImage, Photo } from "./media";
import { type Doc, make } from "./model";
type Tile = Doc<"tile">;
// The Home picture is stored as a board item with a fixed id, because the
// cloud already accepts those. Never delete this record: a deleted id cannot
// be used again. An empty "file" means there is no picture.
const id = "tile/00000000-0000-4000-8000-000000000001";
const board = "board/00000000-0000-4000-8000-000000000001";
const least = 25;
const clamp = (n: number) => Math.round(Math.min(100, Math.max(least, n)));
export function HomePicture({ c }: { c: Context }) {
	const box = useRef<HTMLDivElement>(null),
		input = useRef<HTMLInputElement>(null),
		timer = useRef(0);
	const [draft, set] = useState<number>(),
		[busy, lock] = useState(false),
		[error, fail] = useState("");
	const x = c.docs.find((d): d is Tile => d.id === id && d.kind === "tile");
	const stored = x?.w;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a newly stored size replaces the draft
	useEffect(() => set(undefined), [stored]);
	const width = clamp(draft ?? stored ?? 100);
	const file = x?.file && c.values.has(x.file) ? x.file : "";
	async function write(patch: Partial<Tile>) {
		const { db } = c;
		await db.transaction("rw", db.rows, db.queue, async () => {
			const old = (await db.rows.get(id))?.value;
			const base: Tile = old
				? JSON.parse(old)
				: { ...make("tile", c.today), id, board, title: "Vision board" };
			const updated = new Date().toISOString();
			await db.save(id, JSON.stringify({ ...base, ...patch, updated }));
		});
	}
	function resize(n: number, wait = 0) {
		const w = clamp(n);
		set(w);
		clearTimeout(timer.current);
		timer.current = window.setTimeout(() => c.run(() => write({ w })), wait);
	}
	function drag(e: React.PointerEvent<HTMLDivElement>) {
		if (!box.current || e.button !== 0) return;
		const el = e.currentTarget,
			from = e.clientX,
			total = box.current.clientWidth;
		el.setPointerCapture(e.pointerId);
		// The picture is centred, so it grows on both sides at once.
		const size = (f: PointerEvent) =>
			clamp(width + (200 * (f.clientX - from)) / total);
		const stop = () => {
			el.onpointermove = el.onpointerup = el.onpointercancel = null;
		};
		el.onpointermove = (f) => set(size(f));
		el.onpointerup = (f) => {
			stop();
			resize(size(f));
		};
		el.onpointercancel = () => {
			stop();
			set(undefined);
		};
	}
	async function upload(picked?: File) {
		if (!picked) return;
		lock(true);
		fail("");
		try {
			const { id: added, ratio } = await attachImage(c, picked, 2560);
			await write({
				format: "Image",
				file: added,
				// Half the height-to-width ratio in %, to hold the space while loading.
				h: Math.round(Math.min(100, Math.max(10, ratio * 50))),
				...(file ? {} : { w: ratio > 1 ? 40 : 100 }),
			});
		} catch (e) {
			fail((e as Error).message);
		} finally {
			lock(false);
		}
	}
	return (
		<div className="homePicture" ref={box}>
			<input
				ref={input}
				type="file"
				hidden
				aria-label="Vision board image"
				accept="image/webp,image/png,image/jpeg"
				onChange={(e) => {
					void upload(e.target.files?.[0]);
					e.target.value = "";
				}}
			/>
			{x && file ? (
				<>
					<div className="frame" style={{ width: `${width}%` }}>
						<div style={{ aspectRatio: `50 / ${x.h}` }} className="hold">
							<Photo c={c} id={file} alt="My vision board" full />
						</div>
						<div className="corner" aria-hidden="true" onPointerDown={drag} />
					</div>
					<div className="bar tools">
						<label>
							<span>Size</span>
							<input
								type="range"
								min={least}
								max={100}
								value={width}
								onChange={(e) => resize(Number(e.target.value), 400)}
							/>
						</label>
						<button
							type="button"
							className="pill"
							disabled={busy}
							onClick={() => input.current?.click()}
						>
							<ImagePlus />
							{busy ? "Uploading…" : "Change image"}
						</button>
						<button
							type="button"
							className="pill"
							disabled={busy}
							onClick={() => {
								if (confirm("Remove your vision board from Home?"))
									c.run(() => write({ format: "Text", file: "" }));
							}}
						>
							<Trash2 />
							Remove
						</button>
					</div>
				</>
			) : (
				<div className="blank">
					<button
						type="button"
						className="primary"
						disabled={busy}
						onClick={() => input.current?.click()}
					>
						<ImagePlus />
						{busy ? "Uploading…" : "Upload your vision board"}
					</button>
					<small>One JPEG, PNG or WebP image, up to 10 MB.</small>
				</div>
			)}
			{error && <p role="alert">{error}</p>}
		</div>
	);
}
