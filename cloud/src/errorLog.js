const KEEP = 50;

/**
 * The server's own failures since it started, for the console's Health
 * card and the host's log. Holds the route and the error text, never a
 * request body, token or user.
 * @param {{now: () => number}} deps
 */
export default function errorLog({ now }) {
	const entries = [];
	return { add, list };

	/** @returns {string} a short id the user can quote */
	function add(route, error) {
		const id = Math.random().toString(36).slice(2, 8);
		const message = String(error?.message || error)
			.replace(/(postgres(ql)?:\/\/)\S+/gi, "$1…")
			.slice(0, 300);
		entries.unshift({ id, at: now(), route, message });
		entries.length = Math.min(entries.length, KEEP);
		console.error(`error ${id} ${route}: ${message}`);
		return id;
	}

	function list() {
		return entries.map((entry) => ({ ...entry }));
	}
}
