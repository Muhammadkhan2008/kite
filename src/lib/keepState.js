const keepers = new Set();
let turn = 0;

document.addEventListener("pause", keepState);

/**
 * Adds something that must be on the phone before Android closes the page.
 * @param {() => Promise<unknown>|undefined} keep
 */
export default function alsoKeep(keep) {
	keepers.add(keep);
}

/**
 * Android may end Kite any time after a pause. When it only makes a new
 * window, it waits for `stateKept`: see PageHandover.kt.
 */
async function keepState() {
	const own = ++turn;
	window.stateKept = false;
	const all = [...keepers].map(async (keep) => keep());
	for (const { reason } of await Promise.allSettled(all)) {
		if (reason) console.error("Something was not kept:", reason);
	}
	if (own === turn) window.stateKept = true;
}
