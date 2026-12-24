import { IDEAS } from "ai/editIdeas";

/**
 * What the user sees of an inline edit: the question, the diff and what to do
 * with it. It stands over the lower part of the editor.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.filename
 * @param {(words: string) => void} options.onAsk
 * @param {() => void} options.onStop
 * @param {() => void} options.onClose
 * @param {() => void} options.onUse
 * @param {() => void} options.onMore
 */
export default function sheet(options) {
	const { title, filename, onAsk, onStop, onClose, onUse, onMore } = options;
	let isBusy = false;
	const $diff = <div className="ai-diff scroll" hidden={true}></div>;
	const $status = (
		<div className="edit-status" role="status" hidden={true}></div>
	);
	const $input = (
		<textarea
			className="edit-input"
			rows="1"
			enterkeyhint="send"
			placeholder="What should change?"
			oninput={grow}
			onkeydown={onKey}
		></textarea>
	);
	const $send = (
		<button type="button" className="edit-send" onclick={sendOrStop}>
			<span className="icon arrow_upward"></span>
		</button>
	);
	const $ideas = (
		<div className="edit-ideas">
			{Object.values(IDEAS).map(({ label, instruction }) => (
				<button type="button" onclick={() => onAsk(instruction)}>
					{label}
				</button>
			))}
		</div>
	);
	const $result = (
		<div className="edit-result" hidden={true}>
			<button type="button" onclick={onClose}>
				Discard
			</button>
			<button type="button" onclick={onMore}>
				More
			</button>
			<button type="button" className="use" onclick={onUse}>
				Use it
			</button>
		</div>
	);
	const $el = (
		<div className="inline-edit" role="dialog" aria-label="Edit with AI">
			<div className="edit-head">
				<span className="icon kite-agent"></span>
				<strong>{title}</strong>
				<span className="edit-file">{filename}</span>
				<button
					type="button"
					className="icon clearclose"
					aria-label="Close"
					onclick={onClose}
				></button>
			</div>
			{$diff}
			{$status}
			<div className="edit-box">
				{$input}
				{$send}
			</div>
			{$ideas}
			{$result}
		</div>
	);
	setBusy(false);
	return { $el, focus: () => $input.focus(), busy, back, say, result };

	function busy(text) {
		setBusy(true);
		status(text);
	}

	/** The question can be asked again. */
	function back(words, problem = "") {
		setBusy(false);
		if (!$input.value.trim()) $input.value = words;
		grow();
		status(problem, true);
	}

	/** The model answered with words. */
	function say(text) {
		setBusy(false);
		status(text);
		$input.focus();
	}

	/** @param {HTMLElement[]} $lines */
	function result($lines) {
		setBusy(false);
		status("");
		$diff.replaceChildren(...$lines);
		$diff.scrollTop = 0;
		$diff.hidden = false;
		$result.hidden = false;
		$ideas.hidden = true;
		$input.value = "";
		$input.placeholder = "Change it further…";
		grow();
	}

	function setBusy(value) {
		isBusy = value;
		$el.classList.toggle("busy", value);
		$send.title = value ? "Stop" : "Send";
		$send.setAttribute("aria-label", $send.title);
		$send.firstElementChild.className = `icon ${value ? "stop" : "arrow_upward"}`;
	}

	function status(text, isProblem = false) {
		$status.textContent = text;
		$status.hidden = !text;
		$status.classList.toggle("error", isProblem);
	}

	function sendOrStop() {
		if (isBusy) return onStop();
		const words = $input.value.trim();
		if (words) onAsk(words);
		else $input.focus();
	}

	function onKey(event) {
		if (event.key === "Escape") onClose();
		else if (event.key !== "Enter" || event.shiftKey || isBusy) return;
		else sendOrStop();
		event.preventDefault();
		event.stopPropagation();
	}

	function grow() {
		$input.style.height = "auto";
		$input.style.height = `${Math.min($input.scrollHeight, 110)}px`;
	}
}
