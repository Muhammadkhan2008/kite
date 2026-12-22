/** A short wait needs no clock; a long one must not look like a hang. */
const SHOW_TIME = 10;
const SAY_WHY = 45;

/**
 * The line under the chat while the model works. After a while it counts the
 * seconds, and then says who has not answered.
 * @param {string} [name] who is asked
 * @returns {{$el: HTMLElement, stop: () => void}}
 */
export default function waitingLine(name = "The model") {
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
	return { $el, stop: () => clearInterval(timer) };

	function tick() {
		const seconds = Math.floor((Date.now() - started) / 1000);
		if (seconds >= SHOW_TIME) $text.textContent = `Working · ${time(seconds)}`;
		if (seconds < SAY_WHY || $why.isConnected) return;
		$why.textContent = `${name} has not answered yet. It may be thinking, or busy. You can wait, or stop and pick another model.`;
		$el.append($why);
	}
}

function time(seconds) {
	const minutes = Math.floor(seconds / 60);
	return minutes ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}
