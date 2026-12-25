import "./mentionList.scss";

/**
 * A list over the message box, to choose from with a tap or with the arrows
 * and Enter.
 * @template T
 * @param {HTMLTextAreaElement} $input
 * @param {{row: (item: T) => Node[], pick: (item: T) => void}} options
 */
export default function pickList($input, { row, pick }) {
	let shown = [];
	let active = 0;
	const $el = <div className="ai-mentions scroll" hidden={true}></div>;
	$input.addEventListener("keydown", onKey);
	$input.addEventListener("blur", hide);
	return { $el, show, hide };

	/** @param {T[]} items */
	function show(items) {
		shown = items;
		active = 0;
		$el.replaceChildren(...shown.map(button));
		$el.hidden = !shown.length;
		mark();
	}

	function hide() {
		$el.hidden = true;
	}

	function onKey(event) {
		if ($el.hidden) return;
		const { key } = event;
		if (key === "ArrowDown" || key === "ArrowUp") {
			const by = key === "ArrowDown" ? 1 : -1;
			active = (active + by + shown.length) % shown.length;
			mark();
		} else if ((key === "Enter" && !event.ctrlKey) || key === "Tab") {
			pick(shown[active]);
		} else if (key === "Escape") {
			hide();
		} else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	}

	function mark() {
		[...$el.children].forEach(($row, index) => {
			$row.classList.toggle("active", index === active);
			if (index === active) $row.scrollIntoView?.({ block: "nearest" });
		});
	}

	function button(item) {
		return (
			<button
				type="button"
				className="ai-mention"
				onmousedown={stay}
				onclick={() => pick(item)}
			>
				{
					// The gaps are for screen readers.
					row(item).flatMap((it) => [it, " "])
				}
			</button>
		);
	}
}

/** A tap must not close the keyboard. */
export function stay(event) {
	event.preventDefault();
}
