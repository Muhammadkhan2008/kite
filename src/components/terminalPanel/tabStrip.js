/**
 * The row of panel tab chips. The selected chip is always scrolled into
 * view (after add, switch, close, restart, rename and resize), and fades at
 * the edges show that more tabs are hidden to the left or right.
 */

const EDGE = 8;

/** @type {HTMLElement|null} */
let $tabs = null;
let actions = { show() {}, rename() {} };

export default { attach, render, reveal };

/**
 * @param {HTMLElement} tabs
 * @param {{show: (session: any) => void, rename: (session: any) => void}} handlers
 */
function attach(tabs, handlers) {
	$tabs = tabs;
	actions = handlers;
	$tabs.addEventListener("scroll", updateCues, { passive: true });
}

/**
 * @param {Array<{name: string, component: unknown, stopping?: boolean}>} sessions
 * @param {unknown} current the shown terminal component
 */
function render(sessions, current) {
	if (!$tabs) return;
	$tabs.replaceChildren(
		...sessions.map((session) => {
			const selected = session.component === current;
			const $tab = document.createElement("button");
			$tab.type = "button";
			$tab.className = `kite-panel-tab${selected ? " active" : ""}`;
			$tab.textContent = session.stopping
				? `${session.name} · stopping…`
				: session.name;
			$tab.classList.toggle("stopping", !!session.stopping);
			$tab.title = selected ? `${session.name}: tap to rename` : session.name;
			$tab.setAttribute("aria-selected", String(selected));
			$tab.onclick = () =>
				selected ? actions.rename(session) : actions.show(session);
			return $tab;
		}),
	);
	requestAnimationFrame(reveal);
}

/** Scrolls just enough to show the selected chip. */
function reveal() {
	if (!$tabs) return;
	const $active = $tabs.querySelector(".kite-panel-tab.active");
	if ($active) {
		const box = $tabs.getBoundingClientRect();
		const tab = $active.getBoundingClientRect();
		if (tab.left < box.left) {
			$tabs.scrollLeft -= box.left - tab.left + EDGE;
		} else if (tab.right > box.right) {
			$tabs.scrollLeft += tab.right - box.right + EDGE;
		}
	}
	updateCues();
}

function updateCues() {
	if (!$tabs) return;
	const left = $tabs.scrollLeft > 1;
	const right = $tabs.scrollLeft + $tabs.clientWidth < $tabs.scrollWidth - 1;
	$tabs.classList.toggle("more-left", left);
	$tabs.classList.toggle("more-right", right);
}
