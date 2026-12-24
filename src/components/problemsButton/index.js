import "./style.scss";

const MOST = 99;

/**
 * The number of problems, in the header next to Run. It used to be a strip
 * over the right edge of the text, where it covered the code.
 * @param {HTMLElement} $header
 */
export default function problemsButton($header) {
	const $button = (
		<span
			className="icon warningreport_problem problems-button"
			attr-action="problems"
			title={strings.problems}
			onclick={() => acode.exec("open", "problems")}
		></span>
	);

	return {
		/** @param {number} count 0 takes the button away */
		show(count) {
			if (!count) {
				$button.remove();
				return;
			}
			$button.dataset.count = count > MOST ? `${MOST}+` : count;
			$button.setAttribute("aria-label", `${strings.problems}: ${count}`);
			if (!$button.isConnected) $header.lastChild.before($button);
		},
	};
}
