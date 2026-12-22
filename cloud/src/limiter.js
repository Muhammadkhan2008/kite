const MINUTE = 60 * 1000;

/**
 * Requests per minute and visitor for the routes that need no session
 * (sign-in), so nobody can flood the database with sign-in codes.
 * @param {{now: () => number}} deps
 */
export default function limiter({ now }) {
	const visits = new Map();
	let minute = 0;
	return { allow };

	/** @returns {boolean} false when this visitor asked too often */
	function allow(request, name, perMinute) {
		const current = Math.floor(now() / MINUTE);
		if (current !== minute) visits.clear();
		minute = current;
		const key = `${name} ${visitorOf(request)}`;
		const count = (visits.get(key) || 0) + 1;
		visits.set(key, count);
		return count <= perMinute;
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
