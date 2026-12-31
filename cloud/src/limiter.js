const MINUTE = 60 * 1000;

/**
 * Requests per minute (or another time) and visitor, so nobody can flood the
 * database with sign-in codes, the providers with requests or the user list
 * with accounts.
 * @param {{now: () => number, time?: number}} deps
 */
export default function limiter({ now, time = MINUTE }) {
	const visits = new Map();
	let period = 0;
	return { allow };

	/**
	 * @param {Request|string} who a request (counted by address) or a user's id
	 * @returns {boolean} false when this visitor asked too often
	 */
	function allow(who, name, most) {
		const current = Math.floor(now() / time);
		if (current !== period) visits.clear();
		period = current;
		const key = `${name} ${typeof who === "string" ? who : visitorOf(who)}`;
		const count = (visits.get(key) || 0) + 1;
		visits.set(key, count);
		return count <= most;
	}
}

/** One IPv6 connection has countless addresses; their first half is the same. */
function visitorOf(request) {
	const address =
		request.headers.get("cf-connecting-ip") ||
		(request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
		"unknown";
	return address.includes(":") ? address.split(":").slice(0, 4).join(":") : address;
}
