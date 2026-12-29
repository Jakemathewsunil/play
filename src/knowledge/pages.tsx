import { useState, useEffect } from "react";
import type { Context } from "../work";
import { Learning } from "./learning";
function route() {
	return location.hash.split("/").slice(1).join("/");
}
export default function Knowledge({ c }: { c: Context }) {
	const [id, select] = useState(route);
	useEffect(() => {
		const change = () => select(route());
		window.addEventListener("hashchange", change);
		return () => window.removeEventListener("hashchange", change);
	}, []);
	return (
		<div className="knowledge">
			<Learning key={id} c={c} selected={id} />
		</div>
	);
}
