import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Info, Plus } from "lucide-react";
import type { Context } from "./work";
import { type Item, day } from "./product";
import { decimal } from "./life/money";
import { Photo } from "./vision/media";

export const tones = [
	"sky",
	"sage",
	"sand",
	"rose",
	"lilac",
	"butter",
	"blush",
	"mint",
] as const;
export type Tone = (typeof tones)[number];
export function toneOf(text: string): Tone {
	let n = 7;
	for (const s of text) n = (n * 31 + (s.codePointAt(0) || 0)) >>> 0;
	return tones[n % tones.length];
}
// Items keep the old default colour unless one was picked in the editor.
export function tint(x: Pick<Item, "color" | "category" | "title">) {
	return !x.color || x.color === "#ffb489"
		? `var(--${toneOf(x.category || x.title.toLowerCase())})`
		: `color-mix(in srgb, ${x.color} 26%, #fbf9f3)`;
}
const pictures: [RegExp, string][] = [
	[/oat|porridge|cereal|granola/i, "🥣"],
	[/smoothie|juice|shake/i, "🥤"],
	[/salad|bowl|veg|spinach/i, "🥗"],
	[/pasta|spaghetti|noodle|ramen/i, "🍝"],
	[/curry|soup|dal|stew|sambar|lentil/i, "🍲"],
	[/rice|biryani|pulao/i, "🍚"],
	[/egg|omelet/i, "🍳"],
	[/pizza/i, "🍕"],
	[/burger|sandwich|wrap|roll/i, "🌯"],
	[/chicken|meat|beef|mutton/i, "🍗"],
	[/fish|salmon|prawn|tuna|sushi/i, "🐟"],
	[/bread|toast|dosa|roti|chapati|naan/i, "🍞"],
	[/fruit|banana|apple|berr/i, "🍓"],
	[/coffee|tea\b|chai|cafe/i, "☕"],
	[/water|drink/i, "💧"],
	[/run|jog|marathon|5k|10k/i, "🏃"],
	[/walk|steps|hike/i, "👟"],
	[/gym|lift|strength|workout|exercise|fitness/i, "🏋️"],
	[/yoga|pilates|stretch|meditat/i, "🧘"],
	[/swim|surf/i, "🏄"],
	[/read|book|journal|novel/i, "📖"],
	[/sleep|bed\b/i, "🌙"],
	[/skin|face|glow|beauty/i, "🧴"],
	[/clean|tidy|chore|vacuum|sweep|laundry|wash/i, "🧺"],
	[/code|program|python|javascript|web|app|software|software/i, "💻"],
	[/design|draw|paint|art|sketch|canva/i, "🎨"],
	[/video|film|movie|youtube|tiktok|edit/i, "🎬"],
	[/photo|camera|instagram/i, "📷"],
	[/music|guitar|piano|sing|song|spotify/i, "🎵"],
	[/language|spanish|french|portuguese|german|japanese|hindi|english|speak/i, "🗣️"],
	[/writ|blog|copy/i, "✍️"],
	[/study|exam|course|learn|school|college|class|degree/i, "🎓"],
	[/grocer|supermarket|market/i, "🛒"],
	[/transport|bus|train|fuel|gas|petrol|metro|taxi|uber/i, "🚌"],
	[/\bcar\b|drive|vehicle|insurance/i, "🚗"],
	[/shop|cloth|fashion/i, "🛍️"],
	[/gift|birthday|party/i, "🎁"],
	[/rent|home|house|flat|room/i, "🏡"],
	[/phone|mobile|recharge/i, "📱"],
	[/internet|wifi|broadband|domain/i, "🌐"],
	[/electric|power|bulb/i, "💡"],
	[/save|saving|fund|money|financ|budget|invest|salary|income/i, "💰"],
	[/health|doctor|dentist|medic|hospital/i, "🌿"],
	[/eat|food|restaurant|dinner|lunch|takeaway/i, "🍽️"],
	[/fun|game|play|entertain/i, "🎈"],
	[/travel|trip|flight|visit|japan|europe|bali|lisbon|tokyo|paris/i, "✈️"],
	[/family|friend|people|love|relationship|partner/i, "💛"],
	[/work|career|business|job|office|launch|startup|sale/i, "💼"],
	[/star|northern|light|sky/i, "🌌"],
	[/purpose|recreation|development/i, "✨"],
];
export const emoji = (text: string, fallback = "✨") =>
	pictures.find(([r]) => r.test(text))?.[1] ?? fallback;

export function Head({
	title,
	sub,
	right,
	eyebrow,
	info,
}: {
	title: string;
	sub?: ReactNode;
	right?: ReactNode;
	eyebrow?: string;
	info?: string;
}) {
	const [open, show] = useState(false);
	return (
		<div className="head">
			<div>
				{eyebrow && <p className="eyebrow">{eyebrow}</p>}
				<div className="headline">
					<h1>{title}</h1>
					{info && (
						<button
							type="button"
							className="plain infoDot"
							aria-label={`About ${title}`}
							aria-expanded={open}
							onClick={() => show(!open)}
						>
							<Info />
						</button>
					)}
				</div>
				{sub && <p className="sub">{sub}</p>}
				{open && <p className="info">{info}</p>}
			</div>
			{right && <div className="headRight">{right}</div>}
		</div>
	);
}
export function Card({
	title,
	right,
	children,
	className = "",
	style,
}: {
	title?: ReactNode;
	right?: ReactNode;
	children?: ReactNode;
	className?: string;
	style?: CSSProperties;
}) {
	return (
		<section className={`card ${className}`} style={style}>
			{(title || right) && (
				<div className="cardHead">
					{title ? <h2 className="cap">{title}</h2> : <span />}
					{right && <div className="cardRight">{right}</div>}
				</div>
			)}
			{children}
		</section>
	);
}
export const Cap = ({ children }: { children: ReactNode }) => (
	<h2 className="cap out">{children}</h2>
);
export const Chip = ({
	children,
	tone = "sky",
	line = false,
}: {
	children: ReactNode;
	tone?: Tone;
	line?: boolean;
}) => (
	<span className={line ? "chip outline" : `chip ${tone}`}>{children}</span>
);
export function Seg({
	label,
	options,
	value,
	change,
}: {
	label: string;
	options: readonly (string | [string, string])[];
	value: string;
	change: (v: string) => void;
}) {
	return (
		<fieldset className="seg" aria-label={label}>
			{options.map((o) => {
				const [id, name] = typeof o === "string" ? [o, o] : o;
				return (
					<button
						type="button"
						key={id}
						aria-pressed={value === id}
						onClick={() => change(id)}
					>
						{name}
					</button>
				);
			})}
		</fieldset>
	);
}
export function Stepper({
	label,
	prev,
	next,
	names = ["Previous", "Next"],
	children,
	stop,
}: {
	label: ReactNode;
	prev: () => void;
	next: () => void;
	names?: [string, string];
	children?: ReactNode;
	stop?: boolean;
}) {
	return (
		<div className="stepper">
			<button
				type="button"
				className="plain"
				aria-label={names[0]}
				onClick={prev}
			>
				<ChevronLeft />
			</button>
			<span className="stepLabel">
				{label}
				{children}
			</span>
			<button
				type="button"
				className="plain"
				aria-label={names[1]}
				disabled={stop}
				onClick={next}
			>
				<ChevronRight />
			</button>
		</div>
	);
}
// Sits invisibly over a stepper label, so tapping the label opens the picker.
export function Pick({
	label,
	type,
	value,
	change,
	max,
}: {
	label: string;
	type: "date" | "month";
	value: string;
	change: (v: string) => void;
	max?: string;
}) {
	return (
		<input
			className="ghost"
			aria-label={label}
			type={type}
			min={type === "date" ? "1900-01-01" : "1900-01"}
			max={max ?? (type === "date" ? "2200-12-31" : "2200-12")}
			value={value}
			onClick={(e) => {
				try {
					e.currentTarget.showPicker();
				} catch {
					// Older browsers open their own control.
				}
			}}
			onChange={(e) => {
				if (e.target.value && e.target.validity.valid) change(e.target.value);
			}}
		/>
	);
}
export function Track({
	value,
	max = 100,
	label,
	over = false,
}: {
	value: number;
	max?: number;
	label: string;
	over?: boolean;
}) {
	const n = max > 0 ? Math.max(0, Math.min(100, (100 * value) / max)) : 0;
	return (
		<div
			className={over ? "track over" : "track"}
			role="progressbar"
			aria-label={label}
			aria-valuenow={Math.round(n)}
			aria-valuemin={0}
			aria-valuemax={100}
		>
			<i style={{ width: `${n}%` }} />
		</div>
	);
}
export function Tick({
	on,
	label,
	toggle,
	disabled,
	square = false,
}: {
	on: boolean;
	label: string;
	toggle: () => void;
	disabled?: boolean;
	square?: boolean;
}) {
	return (
		<button
			type="button"
			className={square ? "plain box" : "plain dot"}
			data-on={on}
			aria-label={label}
			disabled={disabled}
			onClick={toggle}
		>
			<i>{on && !square && <Check strokeWidth={3} />}</i>
		</button>
	);
}
// Column chart with hatched remainder, as used for weeks and months.
export function Columns({
	data,
	max,
	height = 120,
}: {
	data: { label: string; value: number; text?: string; now?: boolean }[];
	max?: number;
	height?: number;
}) {
	const top = max || Math.max(1, ...data.map((x) => x.value));
	return (
		<div className="columns">
			{data.map((x, i) => (
				<div key={x.label + String(i)} data-now={x.now || undefined}>
					<div className="column" style={{ height }}>
						<i
							style={{
								height: `${Math.min(100, (100 * x.value) / top)}%`,
							}}
						/>
					</div>
					{x.text !== undefined && <b>{x.text}</b>}
					<small>{x.label}</small>
				</div>
			))}
		</div>
	);
}
export function Gauge({ value, label }: { value: number; label: string }) {
	const n = 48,
		at = Math.round(Math.max(0, Math.min(1, value)) * n);
	return (
		<div className="gauge" role="img" aria-label={label}>
			{Array.from({ length: n }, (_, i) => (
				<i key={`t${String(i)}`} data-on={i < at || undefined} />
			))}
			<b style={{ left: `${(100 * at) / n}%` }} />
		</div>
	);
}
export function Cover({
	c,
	id,
	title,
	icon,
}: {
	c: Context;
	id?: string;
	title: string;
	icon?: string;
}) {
	return id && c.values.has(id) ? (
		<div className="cover">
			<Photo c={c} id={id} alt={title} />
		</div>
	) : (
		<div className={`cover blank ${toneOf(title)}`} aria-hidden="true">
			{icon || emoji(title)}
		</div>
	);
}
export const Emoji = ({ children }: { children: string }) => (
	<span className="emoji" aria-hidden="true">
		{children}
	</span>
);
export function Capture({ save }: { save: (title: string) => Promise<void> }) {
	const [text, type] = useState(""),
		[note, say] = useState("");
	useEffect(() => {
		if (!note) return;
		const t = setTimeout(() => say(""), 4000);
		return () => clearTimeout(t);
	}, [note]);
	return (
		<form
			className="capture"
			onSubmit={async (e) => {
				e.preventDefault();
				if (!text.trim()) return;
				try {
					await save(text.trim());
					type("");
					say("Saved to your inbox");
				} catch {
					say("Could not save. Try again.");
				}
			}}
		>
			<input
				aria-label="Catch a thought"
				placeholder="Catch a thought - sort it later"
				maxLength={200}
				value={text}
				onChange={(e) => type(e.target.value)}
			/>
			{text.trim() && (
				<button type="submit" className="primary">
					<Plus />
					Save
				</button>
			)}
			<span role="status">{note}</span>
		</form>
	);
}
export function cash(n: bigint, code: string) {
	return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en", {
		style: "currency",
		currency: code,
		currencyDisplay: "narrowSymbol",
		trailingZeroDisplay: "stripIfInteger",
	} as Intl.NumberFormatOptions).format(
		decimal(n, code) as unknown as number,
	);
}
export const monthName = (
	d: string,
	style: "long" | "short" | "narrow" = "long",
) => day(d).toLocaleDateString("en", { month: style, timeZone: "UTC" });
export const monthYear = (d: string) => `${monthName(d)} ${d.slice(0, 4)}`;
export const dayName = (
	d: string,
	style: "long" | "short" | "narrow" = "short",
) => day(d).toLocaleDateString("en", { weekday: style, timeZone: "UTC" });
export const short = (d: string) => `${+d.slice(8)} ${monthName(d, "short")}`;
export const long = (d: string) => `${+d.slice(8)} ${monthName(d)}`;
export const span = (a: string, b: string) =>
	a.slice(0, 7) === b.slice(0, 7)
		? `${+a.slice(8)} - ${long(b)}`
		: `${long(a)} - ${long(b)}`;
export function useNarrow(px: number) {
	const q = `(max-width:${px}px)`;
	const [on, set] = useState(() => matchMedia(q).matches);
	useEffect(() => {
		const m = matchMedia(q),
			f = () => set(m.matches);
		f();
		m.addEventListener("change", f);
		return () => m.removeEventListener("change", f);
	}, [q]);
	return on;
}
