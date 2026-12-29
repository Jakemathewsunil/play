export function merge(
	id: string,
	base: string | null | undefined,
	local: string | null | undefined,
	remote: string | null,
) {
	if (id.startsWith("payment/") && !base && local && remote) {
		const normalize = (value: string) =>
			JSON.stringify(JSON.parse(value), (k, v) =>
				k === "created" || k === "updated" ? undefined : v,
			);
		return normalize(local) === normalize(remote) ? remote : undefined;
	}
	if (
		!/^(task|event|change|project|habit|routine|goal|challenge|area|rating|board|tile|bucket|plan|meal|transaction|payment|budget|saving|contribution|bill|subscription|trip|activity|pack|person|contact|meetup|gift|memory|debtor|debt)\//.test(
			id,
		) ||
		!local ||
		!remote ||
		(!base && !id.startsWith("change/"))
	)
		return;
	const a = JSON.parse(base || "{}"),
		l = JSON.parse(local),
		r = JSON.parse(remote);
	const same = (x: unknown, y: unknown) =>
		JSON.stringify(x) === JSON.stringify(y);
	for (const k of Object.keys(l)) {
		if (k === "updated") {
			r[k] = [r[k], l[k]].sort().at(-1);
			continue;
		}
		if (same(a[k], l[k])) continue;
		if (!same(a[k], r[k]) && !same(l[k], r[k])) return;
		r[k] = l[k];
	}
	if (
		(r.end && r.end < r.start) ||
		(r.kind === "trip" && r.end < r.date) ||
		(r.time && !r.start && !r.date) ||
		(r.repeat && r.repeat !== "Never" && !r.start && !r.due)
	)
		return;
	return JSON.stringify(r);
}
