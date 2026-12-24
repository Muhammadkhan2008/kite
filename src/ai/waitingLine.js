import duration from "./duration";

/** A short wait needs no clock; a long one must not look like a hang. */
const SHOW_TIME = 4000;
const SAY_WHY = 25_000;

/**
 * The line under the chat while the model works: who is asked and for how
 * long, then what arrives (thoughts, a file being written).
 * @param {string} [name] who is asked
 * @returns {{$el: HTMLElement, say: (what: string) => void, stop: () => void}}
 */
export default function waitingLine(name = "the model") {
	const started = Date.now();
	const $text = <span className="ai-shimmer">Working</span>;
	const $why = <span className="ai-wait-why" role="status"></span>;
	const $el = (
		<div className="ai-thinking">
			<span className="ai-spinner"></span>
			{$text}
		</div>
	);
	const timer = setInterval(tick, 1000);
	let doing = "";
	return { $el, say, stop: () => clearInterval(timer) };

	/** The model answers: say what it does instead of who is asked. */
	function say(what) {
		doing = what;
		$why.remove();
		tick();
	}

	function tick() {
		const waited = Date.now() - started;
		const time = waited >= SHOW_TIME ? ` · ${duration(waited)}` : "";
		if (doing) {
			$text.textContent = `${doing}${time}`;
			return;
		}
		if (time) $text.textContent = `Waiting for ${name}${time}`;
		if (waited < SAY_WHY || $why.isConnected) return;
		$why.textContent = `No answer from ${name} yet. Free and busy servers can take minutes. You can wait, or stop and pick another model.`;
		$el.append($why);
	}
}
