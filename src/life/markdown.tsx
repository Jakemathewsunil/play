import type { ReactNode } from "react";
// A small Markdown reader for sticky notes. It builds React elements, never
// HTML, so nothing typed in a note can run as code.
export const inline =
	/(`[^`\n]+`)|(\*\*(?=\S)[^\n]+?\*\*|__(?=\S)[^\n]+?__)|(~~(?=\S)[^\n]+?~~)|(\*(?=[^\s*])[^*\n]+\*|(?<!\w)_(?=[^\s_])[^_\n]+_(?!\w))|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|(https?:\/\/[^\s<>]*[^\s<>.,;:!?)'"])/;
function text(s: string): ReactNode[] {
	const out: ReactNode[] = [];
	let rest = s;
	for (;;) {
		const m = inline.exec(rest);
		if (!m) break;
		const key = out.length;
		if (m.index) out.push(rest.slice(0, m.index));
		const [all, code, bold, strike, italic, label, href, url] = m;
		if (code) out.push(<code key={key}>{code.slice(1, -1)}</code>);
		else if (bold)
			out.push(<strong key={key}>{text(bold.slice(2, -2))}</strong>);
		else if (strike) out.push(<del key={key}>{text(strike.slice(2, -2))}</del>);
		else if (italic) out.push(<em key={key}>{text(italic.slice(1, -1))}</em>);
		else
			out.push(
				<a key={key} href={href || url} target="_blank" rel="noreferrer">
					{label || url}
				</a>,
			);
		rest = rest.slice(m.index + all.length);
	}
	if (rest) out.push(rest);
	return out;
}
export const fence = /^\s*```/;
// The space after a mark is often left out, so "#Rent" and "-milk" count too.
export const heading = /^(#{1,6})(?:\s+|(?=\p{L}))(.+)$/u;
export const rule = /^\s*([-*_])(\s*\1){2,}\s*$/;
export const quote = /^\s*>\s?/;
export const item =
	/^(\s*)(?:([-+•](?=[\s\p{L}[*`])|\*(?=\s|\p{L}[^*]*$)|\d{1,9}[.)](?=\s|\p{L}))\s*|(?=\[[ xX]?\]\s))(.*)$/u;
const starts = (s: string) =>
	[fence, heading, rule, quote, item].some((r) => r.test(s));
function list(lines: string[], key: number): ReactNode {
	const first = item.exec(lines[0]);
	const depth = first?.[1].length ?? 0,
		numbered = /\d/.test(first?.[2] ?? "");
	const items: { body: string; under: string[] }[] = [];
	for (const line of lines) {
		const m = item.exec(line);
		if (m && (m[1].length <= depth || !items.length))
			items.push({ body: m[3], under: [] });
		else items.at(-1)?.under.push(line);
	}
	const body = items.map((x, i) => {
		const box = /^\[([ xX]?)\]\s+(.*)$/.exec(x.body);
		return (
			<li key={i} className={box ? "todo" : undefined}>
				{box && (!box[1].trim() ? "☐ " : "☑ ")}
				{text(box ? box[2] : x.body)}
				{x.under.length > 0 && list(x.under, 0)}
			</li>
		);
	});
	return numbered ? (
		<ol key={key} start={Number.parseInt(first?.[2] ?? "1", 10)}>
			{body}
		</ol>
	) : (
		<ul key={key}>{body}</ul>
	);
}
export function Markdown({ children }: { children: string }) {
	const lines = children.replace(/\r\n?/g, "\n").split("\n"),
		out: ReactNode[] = [];
	const take = (ok: (s: string) => boolean) => {
		const from = i;
		while (i < lines.length && ok(lines[i])) i++;
		return lines.slice(from, i);
	};
	let i = 0;
	while (i < lines.length) {
		const line = lines[i],
			key = out.length,
			title = heading.exec(line);
		if (!line.trim()) i++;
		else if (fence.test(line)) {
			i++;
			const code = take((s) => !fence.test(s)).join("\n");
			i++;
			out.push(
				<pre key={key}>
					<code>{code}</code>
				</pre>,
			);
		} else if (title) {
			i++;
			// Not real headings: notes would otherwise break the page outline.
			out.push(
				<p key={key} className={`h${Math.min(3, title[1].length)}`}>
					{text(title[2])}
				</p>,
			);
		} else if (rule.test(line)) {
			i++;
			out.push(<hr key={key} />);
		} else if (quote.test(line))
			out.push(
				<blockquote key={key}>
					<Markdown>
						{take((s) => quote.test(s))
							.map((s) => s.replace(quote, ""))
							.join("\n")}
					</Markdown>
				</blockquote>,
			);
		else if (item.test(line)) {
			const numbered = /^\d/.test(line);
			out.push(
				list(
					take(
						(s) =>
							item.test(s) &&
							!rule.test(s) &&
							(/^\s/.test(s) || /^\d/.test(s) === numbered),
					),
					key,
				),
			);
		} else {
			i++;
			const more = take((s) => !!s.trim() && !starts(s));
			out.push(<p key={key}>{text([line, ...more].join("\n"))}</p>);
		}
	}
	return <>{out}</>;
}
