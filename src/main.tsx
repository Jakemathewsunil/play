import { createRoot } from "react-dom/client";
import { Component, type ReactNode } from "react";
import { Settings } from "./settings";
import { Local } from "./local";
import { Account } from "./account";
import "./theme.css";
class Boundary extends Component<{ children: ReactNode }> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		return this.state.failed ? (
			<main className="gate">
				<h1>Play couldn’t open</h1>
				<p>
					Check browser storage permissions. Clearing site data can erase
					unsynced changes.
				</p>
				<button type="button" onClick={() => location.reload()}>
					Retry
				</button>
			</main>
		) : (
			this.props.children
		);
	}
}
if (import.meta.env.PROD && "serviceWorker" in navigator)
	navigator.serviceWorker.register("/sw.js").catch(() => {
		document.body.prepend(
			"Offline reload unavailable. Check browser permissions.",
		);
	});
const root = document.getElementById("root");
if (root)
	createRoot(root).render(
		<Boundary>
			{import.meta.env.MODE === "prototype" ? (
				<Settings db={new Local("play-prototype-v2")} />
			) : (
				<Account />
			)}
		</Boundary>,
	);
