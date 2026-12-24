/** This close to the end counts as reading the newest entry. */
const NEAR = 60;

/**
 * Keeps a list at its newest entry while the user is there, and leaves it
 * alone while they read further up. The browser forgets the position of a
 * list that leaves the page (a closed sidebar); this one comes back where it
 * was, or at the newest entry.
 * @param {HTMLElement} $list
 * @param {(away: boolean) => void} onAway newer entries are out of sight
 */
export default function stickToEnd($list, onAway) {
	let atEnd = true;
	let isShown = true;
	let top = 0;
	$list.addEventListener("scroll", remember, { passive: true });
	new ResizeObserver(resized).observe($list);
	return { follow, toEnd };

	/** After something was added or grew. */
	function follow() {
		if (atEnd) toEnd();
		else onAway(true);
	}

	function toEnd() {
		atEnd = true;
		$list.scrollTop = $list.scrollHeight;
		onAway(false);
	}

	function remember() {
		if (!isShown || !$list.clientHeight) return;
		top = $list.scrollTop;
		atEnd = $list.scrollHeight - top - $list.clientHeight < NEAR;
		if (atEnd) onAway(false);
	}

	/** Also when the keyboard opens: the newest entry stays above it. */
	function resized() {
		const wasShown = isShown;
		isShown = $list.clientHeight > 0;
		if (!isShown) return;
		if (atEnd) toEnd();
		else if (!wasShown) $list.scrollTop = top;
	}
}
