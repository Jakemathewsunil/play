import { useEffect, useRef, useState } from "react";
import {
	BringToFront,
	GripHorizontal,
	Palette,
	Plus,
	SendToBack,
	Trash2,
} from "lucide-react";
import type { Context } from "../work";
import { type Doc, make } from "../vision/model";
import { Head } from "../ui";
import { Inbox, plain, thought } from "../inbox";
import type { Item } from "../product";
import { Markdown } from "./markdown";
import { Write } from "./write";
type Note = Doc<"tile">;
type Box = Pick<Note, "x" | "y" | "w" | "h">;
// Sticky notes are stored as board items under one fixed board id, because the
// cloud already accepts those (the Home picture does the same). It only takes
// whole numbers: x and y 0 to 100, w 12 to 100, h 10 to 100. One step is
// `unit` pixels, so a note settles on the nearest step when it is let go.
const board = "board/00000000-0000-4000-8000-000000000002";
const unit = 14,
	across = 120,
	down = 114;
// The pastels from theme.css, as plain values because the cloud stores those.
const colors = [
	["Yellow", "#f1efcd"],
	["Sand", "#eee2ce"],
	["Pink", "#f0dedd"],
	["Lilac", "#eadfe9"],
	["Blue", "#dfe9f2"],
	["Mint", "#d8eae0"],
	["Green", "#dfe7d2"],
	["Cream", "#fcfaf4"],
];
const between = (n: number, a: number, b: number) =>
	Math.min(b, Math.max(a, n));
const place = (b: Box): Box => ({
	...b,
	x: between(b.x, 0, Math.min(100, across - b.w)),
	y: between(b.y, 0, Math.min(100, down - b.h)),
});
const size = (b: Box): Box => ({
	...b,
	w: between(b.w, 12, Math.min(100, across - b.x)),
	h: between(b.h, 10, Math.min(100, down - b.y)),
});
const whole = ({ x, y, w, h }: Box): Box => ({
	x: Math.round(x),
	y: Math.round(y),
	w: Math.round(w),
	h: Math.round(h),
});
const touching = (a: Box, b: Box) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Moves a note past the next one it touches. Undefined when there is none. */
export function restack(notes: Note[], id: string, way: 1 | -1) {
	const from = notes.findIndex((n) => n.id === id);
	let to = from + way;
	while (notes[to] && !touching(notes[from], notes[to])) to += way;
	if (from < 0 || !notes[to]) return;
	const next = [...notes];
	next.splice(to, 0, ...next.splice(from, 1));
	return next;
}
export function Sticky({ c }: { c: Context }) {
	const view = useRef<HTMLDivElement>(null);
	const [editing, edit] = useState(""),
		[over, hover] = useState(false),
		[message, say] = useState("");
	useEffect(() => {
		if (!message) return;
		const t = setTimeout(() => say(""), 6000);
		return () => clearTimeout(t);
	}, [message]);
	const notes = c.docs
		.filter((d): d is Note => d.kind === "tile" && d.board === board)
		.sort((a, b) => a.layer - b.layer || a.created.localeCompare(b.created));
	/** Changes notes that still exist. A deleted id can never be used again. */
	async function write(patches: Map<string, (old: Note) => Partial<Note>>) {
		const { db } = c;
		await db.transaction("rw", db.rows, db.queue, async () => {
			for (const [id, patch] of patches) {
				const old = (await db.rows.get(id))?.value;
				if (!old) continue;
				const note: Note = JSON.parse(old);
				const next = { ...note, ...patch(note) };
				if (JSON.stringify(next) !== old)
					await db.save(
						id,
						JSON.stringify({ ...next, updated: new Date().toISOString() }),
					);
			}
		});
	}
	function note(p: Partial<Note>, at?: { x: number; y: number }) {
		const el = view.current;
		const shift = (notes.length % 6) * 2;
		const from = at ?? {
			x: el ? (el.scrollLeft + el.clientWidth / 2) / unit - 12 + shift : 0,
			y: el ? (el.scrollTop + el.clientHeight / 2) / unit - 11 + shift : 0,
		};
		return make("tile", c.today, {
			board,
			title: "Sticky note",
			color: "#f1efcd",
			layer: (notes.at(-1)?.layer ?? 0) + 1,
			...whole(place({ ...from, w: 17, h: 15 })),
			...p,
		});
	}
	function insert() {
		const x = note({});
		c.run(async () => {
			await c.db.save(x.id, JSON.stringify(x));
			edit(x.id);
		});
	}
	/** Turns a thought into a note. It leaves the inbox unless it holds more. */
	function stick(id: string, at?: { x: number; y: number }) {
		const { db } = c;
		c.run(async () => {
			const kept = await db.transaction("rw", db.rows, db.queue, async () => {
				const value = (await db.rows.get(id))?.value;
				if (!value) throw Error("That thought is no longer in your inbox.");
				const t: Item = JSON.parse(value);
				const x = note(
					{ notes: [t.title, t.notes].filter(Boolean).join("\n\n") },
					at,
				);
				await db.save(x.id, JSON.stringify(x));
				if (!plain(t)) return true;
				await db.save(id, null);
				return false;
			});
			say(
				kept
					? "Added a sticky note. The task has other details, so it stays in your inbox."
					: "Moved to a sticky note.",
			);
		});
	}
	return (
		<>
			<Head
				title="Important shit"
				sub="Sticky notes for whatever you can’t forget."
				info="Click a note to write. Markdown works: **bold**, *italic*, # heading, - list, [] to-do. Drag a note to move it and drag its corner to resize it. Drag a thought from Empty your head onto the board to make it a note."
				right={
					<button type="button" className="primary" onClick={insert}>
						<Plus />
						Add sticky note
					</button>
				}
			/>
			<section
				className="stickies"
				aria-label="Sticky notes"
				ref={view}
				data-over={over || undefined}
				onDragOver={(e) => {
					if (!e.dataTransfer.types.includes(thought)) return;
					e.preventDefault();
					e.dataTransfer.dropEffect = "move";
					hover(true);
				}}
				onDragLeave={(e) => {
					if (!e.currentTarget.contains(e.relatedTarget as Node | null))
						hover(false);
				}}
				onDrop={(e) => {
					hover(false);
					const id = e.dataTransfer.getData(thought);
					if (!id) return;
					e.preventDefault();
					const box = e.currentTarget.firstElementChild?.getBoundingClientRect();
					if (box)
						stick(id, {
							x: (e.clientX - box.left) / unit - 2,
							y: (e.clientY - box.top) / unit - 1,
						});
				}}
			>
				<div style={{ width: across * unit, height: down * unit }}>
					{notes.map((n, i) => (
						<Paper
							key={n.id}
							x={n}
							level={i + 1}
							editing={editing === n.id}
							edit={(on) =>
								edit((now) => (on ? n.id : now === n.id ? "" : now))
							}
							save={(patch) => c.run(() => write(new Map([[n.id, patch]])))}
							remove={() => c.run(() => c.db.save(n.id, null))}
							up={restack(notes, n.id, 1)}
							back={restack(notes, n.id, -1)}
							stack={(order) =>
								c.run(() =>
									write(
										new Map(
											order.map((t, k) => [t.id, () => ({ layer: k + 1 })]),
										),
									),
								)
							}
						/>
					))}
				</div>
			</section>
			<p className="stuck" role="status">
				{message}
			</p>
			<Inbox c={c} stick={(t) => stick(t.id)} />
		</>
	);
}
function Paper({
	x,
	level,
	editing,
	edit,
	save,
	remove,
	up,
	back,
	stack,
}: {
	x: Note;
	level: number;
	editing: boolean;
	edit: (on: boolean) => void;
	save: (patch: (old: Note) => Partial<Note>) => void;
	remove: () => void;
	up?: Note[];
	back?: Note[];
	stack: (order: Note[]) => void;
}) {
	const [draft, set] = useState<Box>(),
		[painting, paint] = useState(false);
	const moved = useRef(false);
	useEffect(() => set(undefined), [x.x, x.y, x.w, x.h]);
	const at = draft ?? x;
	const name = x.notes.trim().split("\n")[0].slice(0, 40) || "empty note";
	function settle(b: Box) {
		const next = whole(b);
		const same = (["x", "y", "w", "h"] as const).every((k) => next[k] === x[k]);
		set(same ? undefined : next);
		if (!same) save(() => next);
	}
	function drag(e: React.PointerEvent<HTMLElement>, resize = false) {
		moved.current = false;
		if (e.button !== 0) return;
		const el = e.currentTarget,
			from = { x: e.clientX, y: e.clientY },
			start = whole(at);
		const next = (f: PointerEvent) => {
			const dx = (f.clientX - from.x) / unit,
				dy = (f.clientY - from.y) / unit;
			return resize
				? size({ ...start, w: start.w + dx, h: start.h + dy })
				: place({ ...start, x: start.x + dx, y: start.y + dy });
		};
		// Listen on the window: a quick move leaves a small handle at once.
		const stop = new AbortController(),
			on = { signal: stop.signal };
		const mine = (f: PointerEvent) => f.pointerId === e.pointerId;
		addEventListener(
			"pointermove",
			(f) => {
				if (!mine(f)) return;
				if (!moved.current) {
					if (Math.hypot(f.clientX - from.x, f.clientY - from.y) < 4) return;
					moved.current = true;
					el.setPointerCapture(f.pointerId);
				}
				set(next(f));
			},
			on,
		);
		addEventListener(
			"pointerup",
			(f) => {
				if (!mine(f)) return;
				stop.abort();
				if (moved.current) settle(next(f));
			},
			on,
		);
		addEventListener(
			"pointercancel",
			(f) => {
				if (!mine(f)) return;
				stop.abort();
				set(undefined);
			},
			on,
		);
	}
	function keys(e: React.KeyboardEvent) {
		const way = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [0, -1],
			ArrowDown: [0, 1],
		}[e.key];
		if (!way) return;
		e.preventDefault();
		const [dx, dy] = way,
			b = whole(at);
		settle(
			e.shiftKey
				? size({ ...b, w: b.w + dx, h: b.h + dy })
				: place({ ...b, x: b.x + dx, y: b.y + dy }),
		);
	}
	function order(next?: Note[]) {
		if (!next) return;
		// A note being written on is shown on top, so stop to show its real place.
		edit(false);
		stack(next);
	}
	return (
		<article
			className={editing ? "sticky writing" : "sticky"}
			aria-label={`Sticky note: ${name}`}
			style={{
				left: at.x * unit,
				top: at.y * unit,
				width: at.w * unit,
				height: at.h * unit,
				background: x.color,
				zIndex: editing ? 100000 : level,
			}}
		>
			{/* Keep the cursor in the note while its buttons are used. */}
			<div
				className="noteBar"
				role="toolbar"
				aria-label={`Tools for ${name}`}
				onMouseDown={(e) => editing && e.preventDefault()}
			>
				<button
					type="button"
					className="plain mover"
					aria-label={`Move ${name}`}
					title="Drag to move. Arrow keys move, Shift and arrow keys resize."
					onPointerDown={(e) => drag(e)}
					onKeyDown={keys}
				>
					<GripHorizontal />
				</button>
				<button
					type="button"
					className="plain"
					aria-label={`Change color of ${name}`}
					title="Color"
					aria-expanded={painting}
					onClick={() => paint(!painting)}
				>
					<Palette />
				</button>
				<button
					type="button"
					className="plain"
					aria-label={`Send ${name} backward`}
					title="Send backward"
					disabled={!back}
					onClick={() => order(back)}
				>
					<SendToBack />
				</button>
				<button
					type="button"
					className="plain"
					aria-label={`Bring ${name} forward`}
					title="Bring forward"
					disabled={!up}
					onClick={() => order(up)}
				>
					<BringToFront />
				</button>
				<button
					type="button"
					className="plain"
					aria-label={`Delete ${name}`}
					title="Delete"
					onClick={() => {
						if ((!x.notes.trim() && !editing) || confirm("Delete this sticky note?"))
							remove();
					}}
				>
					<Trash2 />
				</button>
			</div>
			{painting && (
				<fieldset
					className="swatches"
					aria-label={`Color of ${name}`}
					onMouseDown={(e) => editing && e.preventDefault()}
				>
					{colors.map(([label, color]) => (
						<button
							type="button"
							className="plain"
							key={color}
							aria-label={label}
							title={label}
							aria-pressed={x.color.toLowerCase() === color}
							style={{ background: color }}
							onClick={() => {
								save(() => ({ color }));
								paint(false);
							}}
						/>
					))}
				</fieldset>
			)}
			{editing ? (
				<Write x={x} save={save} close={() => edit(false)} />
			) : (
				// biome-ignore lint/a11y/useSemanticElements: it can hold links, which a button may not
				<div
					className="words"
					role="group"
					aria-label={`Text of ${name}. Press Enter to edit.`}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: Enter starts writing, and long notes scroll
					tabIndex={0}
					onPointerDown={(e) => {
						const box = e.currentTarget;
						const bar =
							e.clientX > box.getBoundingClientRect().left + box.clientWidth;
						// A finger on the text scrolls. The strip moves the note.
						if (e.pointerType === "mouse" && !bar) drag(e);
						else moved.current = bar;
					}}
					onDragStart={(e) => e.preventDefault()}
					onClick={(e) => {
						const link = (e.target as Element).closest("a");
						if (moved.current) e.preventDefault();
						else if (!link) edit(true);
						moved.current = false;
					}}
					onKeyDown={(e) => {
						if (e.key !== "Enter" || e.target !== e.currentTarget) return;
						e.preventDefault();
						edit(true);
					}}
				>
					{x.notes.trim() ? (
						<Markdown>{x.notes}</Markdown>
					) : (
						<p className="faint">Click to write</p>
					)}
				</div>
			)}
			<div
				className="corner"
				aria-hidden="true"
				onMouseDown={(e) => e.preventDefault()}
				onPointerDown={(e) => drag(e, true)}
			/>
		</article>
	);
}
