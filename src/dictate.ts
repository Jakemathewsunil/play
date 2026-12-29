// Speech to text built into the browser. Free, with no key or account, but
// most browsers send the sound to their maker to turn it into text.
import { useEffect, useRef, useState } from "react";
type Heard = {
	results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
type Recognizer = {
	lang: string;
	interimResults: boolean;
	continuous: boolean;
	onresult: ((e: Heard) => void) | null;
	onerror: ((e: { error: string }) => void) | null;
	onend: (() => void) | null;
	start: () => void;
	abort: () => void;
	stop: () => void;
};
const reasons: Record<string, string> = {
	"not-allowed": "Allow the microphone for Play in your browser, then try again.",
	"service-not-allowed": "This browser does not allow dictation.",
	"audio-capture": "No microphone was found.",
	network: "Dictation needs an internet connection.",
	"no-speech": "Nothing was heard. Try again.",
};
export function useDictation(
	hear: (text: string) => void,
	fail: (reason: string) => void,
) {
	const w = window as unknown as Record<string, (new () => Recognizer) | undefined>;
	const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
	const live = useRef<Recognizer | null>(null);
	const [listening, set] = useState(false);
	const cancel = () => {
		const r = live.current;
		live.current = null;
		set(false);
		if (r) {
			r.onresult = r.onerror = r.onend = null;
			r.abort();
		}
	};
	useEffect(() => cancel, []);
	function start() {
		if (!Speech) return;
		cancel();
		const r = new Speech();
		live.current = r;
		r.lang = navigator.language || "en-IN";
		r.interimResults = true;
		r.continuous = false;
		r.onresult = (e) =>
			hear(
				Array.from(e.results, (x) => x[0].transcript)
					.join(" ")
					.replace(/\s+/g, " ")
					.trim(),
			);
		r.onerror = (e) => {
			if (e.error !== "aborted")
				fail(reasons[e.error] || "Dictation stopped. Try again.");
		};
		r.onend = () => {
			live.current = null;
			set(false);
		};
		try {
			r.start();
			set(true);
		} catch {
			cancel();
			fail("Dictation could not start. Try again.");
		}
	}
	return {
		supported: !!Speech,
		listening,
		start,
		/** Keeps what was said so far. */
		stop: () => live.current?.stop(),
		/** Drops anything still being worked out. */
		cancel,
	};
}
