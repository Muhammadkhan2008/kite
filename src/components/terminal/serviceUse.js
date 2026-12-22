/** A terminal closed and opened again finds the server still running. */
const GRACE = 5000;

const users = new Set();
let ending = null;

/**
 * Who needs Android's terminal service. The terminal server runs in it, so
 * when it ends, every shell ends: those in editor tabs, those in the panel at
 * the bottom, and an installation. It may only end when nobody is left.
 */
export default { hold, release };

/** @param {unknown} user */
function hold(user) {
	users.add(user);
	clearTimeout(ending);
}

/** @param {unknown} user */
function release(user) {
	users.delete(user);
	clearTimeout(ending);
	if (users.size) return;
	ending = setTimeout(() => globalThis.Executor?.stopService(), GRACE);
}
