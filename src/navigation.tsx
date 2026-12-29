import {
	ArrowDown,
	ArrowUp,
	CalendarDays,
	ChevronDown,
	ChevronLeft,
	Compass,
	CreditCard,
	Eye,
	EyeOff,
	Flag,
	Folder,
	GraduationCap,
	Grid2x2Check,
	HardDrive,
	House,
	HousePlus,
	ListChecks,
	Menu,
	ChartPie,
	RefreshCw,
	Repeat2,
	RotateCcw,
	Send,
	Settings as Gear,
	Settings2,
	SlidersHorizontal,
	Star,
	StickyNote,
	Sunrise,
	SwatchBook,
	UserRound,
	Users,
	Soup,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Row } from "./local";
// Removed from the app at the owner's request. The cloud still expects these ids
// in a saved page order, and anything written there stays in the database.
const retired = ["Vision Board", "Knowledge Base"];
// The cloud rejects page names it does not know, so Important Shit is saved
// under the free Vision Board name. `stored` and `loaded` translate.
const stored = (k: string) => (k === "Important Shit" ? "Vision Board" : k);
const loaded = (k: string) => (k === "Vision Board" ? "Important Shit" : k);
export const lifestyle = [
	"Meals",
	"Money",
	"Travel",
	"Household",
	"People",
	"Important Shit",
];
export const vision = [
	"Your Year",
	"Life Wheel",
	"Goals",
	"Bucket List",
	"Challenges",
];
export const productivity = [
	"Home",
	"Planner",
	"Tasks",
	"Habits",
	"Routines",
	"Projects",
	"Weekly Reset",
];
const icons = {
	Home: House,
	Planner: CalendarDays,
	Tasks: ListChecks,
	Habits: Repeat2,
	Projects: Folder,
	"Weekly Reset": RotateCcw,
	"Your Year": Compass,
	"Life Wheel": ChartPie,
	Goals: Flag,
	"Bucket List": Star,
	Challenges: Grid2x2Check,
	Meals: Soup,
	Money: CreditCard,
	Learning: GraduationCap,
	Travel: Send,
	Household: HousePlus,
	People: Users,
	"Important Shit": StickyNote,
	Personalization: Settings2,
	Calendar: CalendarDays,
	Categories: SwatchBook,
	Storage: HardDrive,
	Synchronization: RefreshCw,
	Account: UserRound,
	Navigation: SlidersHorizontal,
};
// Page ids stay as they were because synced preferences store them.
// Only the wording on screen changes.
const labels: Record<string, string> = {
	Planner: "Plan",
	"Weekly Reset": "Reset",
	"Your Year": "Your year",
	"Life Wheel": "Life wheel",
	"Bucket List": "Bucket list",
	"Important Shit": "Important shit",
};
export const named = (k: string) => labels[k] || k;
// "group" ids are also synced. Self-care reuses the old Knowledge switch.
const groups = [
	{
		title: "Productivity",
		id: "productGroup",
		pages: [
			"Planner",
			"Tasks",
			"Habits",
			"Projects",
			"Weekly Reset",
		],
	},
	{
		title: "Vision",
		id: "visionGroup",
		pages: ["Your Year", "Life Wheel", "Goals", "Bucket List"],
	},
	{ title: "Self-care", id: "knowledgeGroup", pages: ["Challenges", "Meals"] },
	{
		title: "Lifestyle",
		id: "lifeGroup",
		pages: [
			"Money",
			"Learning",
			"Travel",
			"Household",
			"People",
			"Important Shit",
		],
	},
];
export const settings = [
	"Personalization",
	"Calendar",
	"Categories",
	"Storage",
	"Synchronization",
	"Account",
	"Navigation",
];
const defaults = Object.keys(icons).filter((k) => k !== "Navigation");
type Save = (id: string, value: string) => Promise<void>;
export function useNavigation(rows: Row[] | undefined, save: Save) {
	const read = (id: string, fallback: string) =>
		rows?.find((r) => r.id === id)?.value ?? fallback;
	const savedOrder = read("order", defaults.join(","))
		.split(",")
		.map(loaded)
		.filter((k) => defaults.includes(k));
	const order = [
		...defaults.filter((k) => !savedOrder.includes(k)),
		...savedOrder,
	];
	const mode = (k: string) => read(`nav/${stored(k)}`, "visible");
	const visible = order.filter((k) => mode(k) !== "hidden");
	const recent = read("recent", "")
		.split(",")
		.map(loaded)
		.filter((k) => visible.includes(k) || k === "Navigation");
	const [asked, set] = useState(
		location.hash.slice(1).split("/")[0].replaceAll("%20", " ") || "Home",
	);
	// Old links to the removed pages open Home.
	const requested = retired.includes(asked) ? "Home" : asked;
	// Routines is a view of Habits, so it follows that page's visibility.
	const tab =
		visible.includes(requested) ||
		(requested === "Routines" && visible.includes("Habits"))
			? requested
			: "Navigation";
	const [mobile, narrow] = useState(matchMedia("(max-width:800px)").matches);
	const [drawer, setDrawer] = useState(false);
	useEffect(() => {
		const q = matchMedia("(max-width:800px)");
		const resize = () => narrow(q.matches);
		q.addEventListener("change", resize);
		return () => q.removeEventListener("change", resize);
	}, []);
	const collapsed = mobile ? !drawer : read("rail", "open") === "closed";
	useEffect(() => {
		function back() {
			set(
				location.hash.slice(1).split("/")[0].replaceAll("%20", " ") || "Home",
			);
		}
		window.addEventListener("hashchange", back);
		return () => window.removeEventListener("hashchange", back);
	}, []);
	function visit(k: string) {
		setDrawer(false);
		set(k);
		location.hash = k;
		if (k === "Routines") return;
		void save(
			"recent",
			[k, ...recent.filter((r) => r !== k)].slice(0, 3).map(stored).join(","),
		);
	}
	function item(k: string) {
		const Icon = k === "Routines" ? Sunrise : icons[k as keyof typeof icons];
		return (
			<button
				key={k}
				title={named(k)}
				type="button"
				className="navItem"
				aria-current={tab === k ? "page" : undefined}
				onClick={() => visit(k)}
			>
				<Icon />
				<span>{named(k)}</span>
			</button>
		);
	}
	function move(i: number, d: number) {
		const copy = [...order];
		copy.splice(i + d, 0, ...copy.splice(i, 1));
		const names = [...copy, ...retired].map(stored);
		void save("order", [...new Set(names)].join(","));
	}
	const pinned = visible.filter((k) => mode(k) === "pinned");
	const inSettings = settings.includes(tab);
	const menu = (
		<nav aria-label="Play">
			{mode("Home") === "visible" && item("Home")}
			{pinned.length > 0 && (
				<div className="favorites">
					<p className="group">Favorites</p>
					{pinned.map(item)}
				</div>
			)}
			{groups.map((g) => {
				const open = read(g.id, "open") === "open";
				const list = visible
					.filter((k) => g.pages.includes(k) && mode(k) !== "pinned")
					.flatMap((k) => (k === "Habits" ? [k, "Routines"] : [k]));
				return (
					list.length > 0 && (
						<div key={g.id}>
							<button
								type="button"
								className="group"
								aria-expanded={open}
								onClick={() => save(g.id, open ? "closed" : "open")}
							>
								{g.title}
								<ChevronDown />
							</button>
							{open && list.map(item)}
						</div>
					)
				);
			})}
		</nav>
	);
	const footer = (
		<button
			type="button"
			className="navItem"
			title="Settings"
			aria-current={inSettings ? "page" : undefined}
			onClick={() =>
				visit(
					visible.includes("Personalization") ? "Personalization" : "Navigation",
				)
			}
		>
			<Gear />
			<span>Settings</span>
		</button>
	);
	const settingsTabs = (
		<fieldset className="seg" aria-label="Settings pages">
			{settings
				.filter((k) => k === "Navigation" || visible.includes(k))
				.map((k) => (
					<button
						type="button"
						key={k}
						aria-pressed={tab === k}
						onClick={() => visit(k)}
					>
						{k}
					</button>
				))}
		</fieldset>
	);
	const editor = (
		<section className="card">
			<p>
				Pin pages to Favorites or hide them from the sidebar. Hidden pages keep
				their data.
			</p>
			{order.map((k, i) => (
				<div className="row organize" key={k}>
					<span>{named(k)}</span>
					<div>
						<button
							type="button"
							aria-label={`Move ${named(k)} up`}
							disabled={i === 0}
							onClick={() => move(i, -1)}
						>
							<ArrowUp />
						</button>
						<button
							type="button"
							aria-label={`Move ${named(k)} down`}
							disabled={i === order.length - 1}
							onClick={() => move(i, 1)}
						>
							<ArrowDown />
						</button>
						<button
							type="button"
							aria-label={`Pin ${named(k)}`}
							aria-pressed={mode(k) === "pinned"}
							onClick={() =>
								save(`nav/${stored(k)}`, mode(k) === "pinned" ? "visible" : "pinned")
							}
						>
							<Star />
						</button>
						<button
							type="button"
							aria-label={`${mode(k) === "hidden" ? "Show" : "Hide"} ${named(k)}`}
							onClick={() =>
								save(`nav/${stored(k)}`, mode(k) === "hidden" ? "visible" : "hidden")
							}
						>
							{mode(k) === "hidden" ? <EyeOff /> : <Eye />}
						</button>
					</div>
				</div>
			))}
			{recent.length > 0 && (
				<div className="recent">
					<h2 className="cap">Recent pages</h2>
					<div className="bar">
						{recent.map((k) => (
							<button type="button" key={k} onClick={() => visit(k)}>
								{named(k)}
							</button>
						))}
					</div>
				</div>
			)}
		</section>
	);
	return {
		tab,
		menu,
		footer,
		settingsTabs,
		inSettings,
		editor,
		collapsed,
		toggle: (
			<button
				type="button"
				className="plain toggle"
				aria-label="Sidebar"
				aria-expanded={!collapsed}
				onClick={() =>
					mobile
						? setDrawer(!drawer)
						: save("rail", collapsed ? "open" : "closed")
				}
			>
				{mobile ? <Menu /> : <ChevronLeft />}
			</button>
		),
	};
}
