// Play: hands the owner's own Google calendars to Play, view only.
// Paste this whole file into a Supabase Edge Function named google-calendar.
// The private links live in a secret named GOOGLE_CALENDAR_LINKS, never here.
const site = "https://play-personal.pages.dev";
const link = /https:\/\/calendar\.google\.com\/calendar\/ical\/[^\s,"'<>]+?\.ics/g;
const wanted =
	/^(UID|SUMMARY|LOCATION|DESCRIPTION|DTSTART|DTEND|DURATION|RRULE|RDATE|EXDATE|RECURRENCE-ID|STATUS)[;:]/;

/** Keeps only what Play shows. Guests, reminders and old events are dropped. */
export function trim(source: string, cutoff: string) {
	const out: string[] = [];
	let event: string[] | undefined,
		nested = 0;
	const digits = (list: string[], name: string) =>
		list.find((l) => l.startsWith(name))?.match(/:(\d{8})/)?.[1] ?? "";
	for (const line of source.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
		if (line === "BEGIN:VEVENT") {
			event = [];
			nested = 0;
		} else if (line === "END:VEVENT" && event) {
			const until = event
				.find((l) => l.startsWith("RRULE"))
				?.match(/UNTIL=(\d{8})/)?.[1];
			const repeats = event.some((l) => /^R(RULE|DATE)/.test(l));
			const last = [
				digits(event, "DTSTART"),
				digits(event, "DTEND"),
				digits(event, "RECURRENCE-ID"),
				until ?? "",
			]
				.sort()
				.at(-1) as string;
			if ((repeats && !until) || last >= cutoff)
				out.push("BEGIN:VEVENT", ...event, "END:VEVENT");
			event = undefined;
		} else if (event) {
			if (line.startsWith("BEGIN:")) nested++;
			else if (line.startsWith("END:")) nested--;
			else if (!nested && wanted.test(line)) event.push(line.slice(0, 8000));
		} else if (/^X-WR-(CALNAME|TIMEZONE):/.test(line)) out.push(line);
	}
	return out.join("\n");
}
async function hash(text: string) {
	const bytes = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(text),
	);
	return Array.from(new Uint8Array(bytes), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
}
export async function handle(
	req: Request,
	env: (name: string) => string | undefined,
	get: typeof fetch = fetch,
) {
	const headers = {
		"Access-Control-Allow-Origin": site,
		"Access-Control-Allow-Methods": "POST, OPTIONS",
		"Access-Control-Allow-Headers":
			req.headers.get("access-control-request-headers") ??
			"authorization, x-client-info, apikey, content-type",
		"Cache-Control": "no-store",
		Vary: "Origin",
	};
	const reply = (body: unknown, status = 200) =>
		Response.json(body, { status, headers });
	if (req.method === "OPTIONS") return new Response(null, { headers });
	if (req.method !== "POST") return reply({ error: "method" }, 405);
	// Only the signed-in owner of Play may read anything.
	const authorization = req.headers.get("authorization") ?? "",
		apikey = req.headers.get("apikey") ?? "";
	const owner = await get(`${env("SUPABASE_URL")}/rest/v1/rpc/play_owner`, {
		method: "POST",
		headers: { authorization, apikey, "content-type": "application/json" },
		body: "{}",
	});
	if (!owner.ok || (await owner.json()) !== true)
		return reply({ error: "private" }, 403);
	const { known = {} } = await req.json().catch(() => ({}));
	const links = [
		...new Set((env("GOOGLE_CALENDAR_LINKS") ?? "").match(link) ?? []),
	].slice(0, 10);
	const cutoff = new Date(Date.now() - 400 * 86400000)
		.toISOString()
		.slice(0, 10)
		.replaceAll("-", "");
	const calendars = await Promise.all(
		links.map(async (url) => {
			const id = (await hash(url)).slice(0, 16);
			try {
				const res = await get(url, {
					redirect: "error",
					signal: AbortSignal.timeout(20000),
				});
				const source = await res.text();
				if (!res.ok || !source.startsWith("BEGIN:VCALENDAR"))
					return { id, error: true };
				const text = trim(source, cutoff);
				const version = await hash(text);
				return known?.[id] === version
					? { id, version }
					: { id, version, text };
			} catch {
				// Never repeat the link in an error.
				return { id, error: true };
			}
		}),
	);
	return reply({ calendars });
}
// deno-lint-ignore no-explicit-any
const runtime = (globalThis as any).Deno;
if (runtime) runtime.serve((req: Request) => handle(req, (n) => runtime.env.get(n)));
