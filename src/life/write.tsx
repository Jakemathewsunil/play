import { useEffect, useRef } from "react";
import type { Doc } from "../vision/model";
import { fence, heading, inline, item, quote, rule } from "./markdown";
type Note = Doc<"tile">;
const limit = 20000;
// The note is an editable block that always holds the exact Markdown typed. After
// each change it is drawn again with its formatting. Text only ever goes in as
// text nodes, so nothing typed can run as code.
const span = (name: string, ...inside: (Node | string)[]) => {
	const el = document.createElement("span");
	el.className = name;
	el.append(...inside);
	return el;
};
function words(s: string): (Node | string)[] {
	const out: (Node | string)[] = [];
	let rest = s;
	for (;;) {
		const m = inline.exec(rest);
		if (!m) break;
		if (m.index) out.push(rest.slice(0, m.index));
		const [all, code, bold, strike, italic, label] = m;
		const wrap = (name: string, n: number) =>
			out.push(
				span("sign", all.slice(0, n)),
				span(name, ...words(all.slice(n, -n))),
				span("sign", all.slice(-n)),
			);
		if (code)
			out.push(
				span("sign", "`"),
				span("code", all.slice(1, -1)),
				span("sign", "`"),
			);
		else if (bold) wrap("bold", 2);
		else if (strike) wrap("strike", 2);
		else if (italic) wrap("italic", 1);
		else if (label)
			out.push(
				span("sign", "["),
				span("link", label),
				span("sign", all.slice(label.length + 1)),
			);
		else out.push(span("link", all));
		rest = rest.slice(m.index + all.length);
	}
	if (rest) out.push(rest);
	return out;
}
function draw(text: string) {
	const out: (Node | string)[] = [];
	let code = false;
	for (const [i, line] of text.split("\n").entries()) {
		if (i) out.push("\n");
		if (fence.test(line)) {
			code = !code;
			out.push(span("sign", line));
			continue;
		}
		if (code) {
			if (line) out.push(span("code", line));
			continue;
		}
		const title = heading.exec(line),
			point = item.exec(line),
			said = quote.exec(line);
		if (title)
			out.push(
				span(
					`h${Math.min(3, title[1].length)}`,
					span("sign", line.slice(0, line.length - title[2].length)),
					...words(title[2]),
				),
			);
		else if (rule.test(line)) out.push(span("sign", line));
		else if (said)
			out.push(span("sign", said[0]), ...words(line.slice(said[0].length)));
		else if (point) {
			const start = line.slice(0, line.length - point[3].length);
			if (start) out.push(span("sign", start));
			out.push(...words(point[3]));
		} else out.push(...words(line));
	}
	return out;
}
const raw = (n: Node): string =>
	n.nodeName === "BR"
		? "\n"
		: n.nodeType === Node.TEXT_NODE
			? (n.nodeValue ?? "")
			: Array.from(n.childNodes, raw).join("");
/** The block ends in a <br> so an empty last line can be seen. It is not text. */
function read(el: HTMLElement) {
	const s = raw(el).replace(/\r\n?/g, "\n");
	return el.lastChild?.nodeName === "BR" ? s.slice(0, -1) : s;
}
function selected(el: HTMLElement, most: number): [number, number] {
	const s = getSelection();
	if (!s?.rangeCount || !el.contains(s.anchorNode)) return [most, most];
	const r = s.getRangeAt(0);
	const at = (node: Node, offset: number) => {
		const before = document.createRange();
		before.setStart(el, 0);
		before.setEnd(node, offset);
		return Math.min(most, raw(before.cloneContents()).length);
	};
	return [
		at(r.startContainer, r.startOffset),
		at(r.endContainer, r.endOffset),
	];
}
function paint(el: HTMLElement, text: string, caret?: number) {
	el.replaceChildren(...draw(text), document.createElement("br"));
	el.dataset.empty = String(!text);
	if (caret === undefined) return;
	const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	let left = caret,
		to: [Node, number] = [el, el.childNodes.length - 1];
	for (let n = walk.nextNode(); n; n = walk.nextNode()) {
		const s = n.nodeValue ?? "";
		// Just after a line break the cursor belongs on the next line.
		if (left < s.length || (left === s.length && !s.endsWith("\n"))) {
			to = [n, left];
			break;
		}
		left -= s.length;
	}
	getSelection()?.collapse(...to);
}
/** Enter in a list starts the next point. On an empty point it ends the list. */
export function enter(text: string, a: number, b: number): [string, number] {
	const from = a ? text.lastIndexOf("\n", a - 1) + 1 : 0;
	const line = text.slice(from, a);
	const m = rule.test(line) ? null : item.exec(line);
	if (m && !m[3].replace(/^\[[ xX]?\]\s*$/, "").trim())
		return [text.slice(0, from) + text.slice(b), from];
	const number = Number.parseInt(m?.[2] ?? "", 10);
	const next = m
		? `\n${m[1]}${number >= 0 ? `${number + 1}${m[2].slice(-1)} ` : m[2] ? `${m[2]} ` : ""}${/^\[[ xX]?\]\s/.test(m[3]) ? "[ ] " : ""}`
		: "\n";
	return [text.slice(0, a) + next + text.slice(b), a + next.length];
}
export function Write({
	x,
	save,
	close,
}: {
	x: Note;
	save: (patch: (old: Note) => Partial<Note>) => void;
	close: () => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	const latest = useRef(x.notes),
		known = useRef(x.notes),
		timer = useRef(0);
	function flush() {
		clearTimeout(timer.current);
		if (latest.current === known.current) return;
		const mine = latest.current,
			before = known.current;
		known.current = mine;
		save((old) => {
			if (old.notes === before || old.notes === mine) return { notes: mine };
			// Changed on another device meanwhile: keep both texts.
			const notes = `${old.notes}\n\n---\n\n${mine}`;
			known.current = notes;
			if (latest.current === mine) {
				latest.current = notes;
				if (box.current) paint(box.current, notes, notes.length);
			}
			return { notes };
		});
	}
	const finish = useRef(flush);
	finish.current = flush;
	useEffect(() => {
		const el = box.current;
		if (!el) return;
		// Drawing the text again clears the browser's own undo, so keep one here.
		type Step = { text: string; at: number };
		const past: Step[] = [],
			future: Step[] = [];
		let typed = 0,
			caret = latest.current.length;
		function set(text: string, at: number) {
			if (!el) return;
			latest.current = text;
			caret = at;
			paint(el, text, at);
			clearTimeout(timer.current);
			timer.current = window.setTimeout(() => finish.current(), 500);
		}
		function change(text: string, at: number) {
			if (text.length > limit && text.length > latest.current.length) {
				set(latest.current, caret);
				return;
			}
			if (text !== latest.current) {
				// Quick typing is undone in one go.
				if (Date.now() - typed > 600 || !past.length)
					past.push({ text: latest.current, at: caret });
				typed = Date.now();
				future.length = 0;
			}
			set(text, at);
		}
		function step(from: Step[], to: Step[]) {
			const s = from.pop();
			if (!s) return;
			to.push({ text: latest.current, at: caret });
			typed = 0;
			set(s.text, s.at);
		}
		const put = (s: string) => {
			const text = latest.current,
				[a, b] = selected(el, text.length);
			// Writing somewhere else is a separate thing to undo.
			if (b !== caret) typed = 0;
			change(text.slice(0, a) + s + text.slice(b), a + s.length);
		};
		const sync = () => {
			const text = read(el);
			change(text, selected(el, text.length)[1]);
		};
		const stop = new AbortController(),
			on = { signal: stop.signal };
		el.addEventListener(
			"beforeinput",
			(e) => {
				if (e.isComposing) return;
				if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
					e.preventDefault();
					if (e.inputType === "historyUndo") step(past, future);
					else step(future, past);
				} else if (e.inputType === "insertText" && e.data && e.cancelable) {
					// The browser would split text with line breaks into blocks.
					e.preventDefault();
					put(e.data.replace(/\r\n?/g, "\n"));
				} else if (
					e.inputType === "insertParagraph" ||
					e.inputType === "insertLineBreak"
				) {
					e.preventDefault();
					typed = 0;
					change(
						...enter(latest.current, ...selected(el, latest.current.length)),
					);
				}
			},
			on,
		);
		el.addEventListener(
			"input",
			(e) => {
				// Phone keyboards build a word in steps. Drawing would interrupt them.
				if ((e as InputEvent).isComposing) {
					latest.current = read(el).slice(0, limit);
					el.dataset.empty = String(!latest.current);
					clearTimeout(timer.current);
					timer.current = window.setTimeout(() => finish.current(), 500);
				} else sync();
			},
			on,
		);
		el.addEventListener("compositionstart", () => {
			past.push({ text: latest.current, at: caret });
			future.length = 0;
		}, on);
		el.addEventListener("compositionend", () => sync(), on);
		el.addEventListener(
			"paste",
			(e) => {
				e.preventDefault();
				typed = 0;
				put(
					(e.clipboardData?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n"),
				);
			},
			on,
		);
		el.addEventListener(
			"keydown",
			(e) => {
				if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
				const k = e.key.toLowerCase();
				if (k !== "z" && k !== "y") return;
				e.preventDefault();
				if (k === "z" && !e.shiftKey) step(past, future);
				else step(future, past);
			},
			on,
		);
		el.focus();
		paint(el, latest.current, latest.current.length);
		el.scrollTop = el.scrollHeight;
		const leave = () => finish.current();
		addEventListener("pagehide", leave, on);
		return () => {
			stop.abort();
			leave();
		};
	}, []);
	return (
		// biome-ignore lint/a11y/useSemanticElements: a textarea cannot show formatting
		<div
			ref={box}
			className="words writer"
			contentEditable="plaintext-only"
			suppressContentEditableWarning
			role="textbox"
			tabIndex={0}
			aria-multiline="true"
			aria-label="Note text"
			data-placeholder="Write something. Markdown works."
			onBlur={(e) => {
				// Switching windows also blurs; keep writing in that case.
				if (document.activeElement !== e.target) close();
			}}
			onKeyDown={(e) => e.key === "Escape" && close()}
		/>
	);
}
