/** More than this would push the answer off a phone's screen. */
const LETTERS = 320;
const LINES = 7;

/**
 * What the user said, for its bubble. A long text, such as a task that Kite
 * wrote, shows its first lines and a button for the rest.
 * @param {string} text
 * @returns {HTMLElement[]}
 */
export default function saidText(text) {
	const $text = <div className="ai-said">{text}</div>;
	if (text.length <= LETTERS && text.split("\n").length <= LINES)
		return [$text];
	const $more = (
		<button type="button" className="ai-said-more" onclick={toggle}></button>
	);
	toggle();
	return [$text, $more];

	function toggle() {
		const isShort = $text.classList.toggle("short");
		$more.textContent = isShort ? "Show all" : "Show less";
		$more.setAttribute("aria-expanded", String(!isShort));
	}
}
