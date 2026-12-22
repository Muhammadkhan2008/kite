const MINUTE = 60 * 1000;
const MAX_VISITORS = 10000;

/**
 * Requests per minute and visitor for the routes that need no session
 * (sign-in), so nobody can flood the database with sign-in codes.
 * @param {{now: () => number}} deps
 */
export default function limiter({ now }) {
	const visits = new Map();
	return { allow };

	/** @returns {boolean} false when this visitor asked too often */
	function allow(request, name, perMinute) {
		const visitor =
			request.headers.get("cf-connecting-ip") ||
			(request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
			"unknown";
		const key = `${name} ${visitor}`;
		const minute = Math.floor(now() / MINUTE);
		if (visits.size > MAX_VISITORS) {
			for (const [id, visit] of visits) if (visit.minute !== minute) visits.delete(id);
		}
		const visit = visits.get(key);
		if (visit?.minute !== minute) {
			visits.set(key, { minute, count: 1 });
			return true;
		}
		visit.count++;
		return visit.count <= perMinute;
	}
}
