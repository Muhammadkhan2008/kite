/**
 * Kite Cloud's host puts an unused server to sleep. The first request then
 * waits for it, or gets a gateway error page instead of Kite's own JSON.
 */
export const WAKING = "Kite Cloud is starting. This can take a minute…";

/** How long to keep asking a server that is starting, and how often. */
export const WAKE_LIMIT = 90_000;
export const WAKE_WAIT = 4_000;

/**
 * @param {number} status
 * @param {object|null} data the answer's JSON, null when it was not JSON
 */
export function isWaking(status, data) {
	return [502, 503, 504].includes(status) && !data?.error;
}

/** A model request that waits for a starting server; the answer is not read. */
export async function modelAwake(url, init) {
	const until = Date.now() + WAKE_LIMIT;
	for (;;) {
		const response = await fetch(url, init);
		if (![502, 503, 504].includes(response.status)) return response;
		const data = await response
			.clone()
			.json()
			.catch(() => null);
		if (data?.error || Date.now() >= until) return response;
		await pause(init.signal);
	}
}

/**
 * fetch() that asks again while the server is starting. Only for requests
 * that change nothing when sent twice.
 * @param {string} url
 * @param {RequestInit} init
 * @param {number} [limit] how long to keep asking, 0 = ask once
 * @returns {Promise<{response: Response, data: object|null}>}
 */
export default async function fetchAwake(url, init, limit = WAKE_LIMIT) {
	const until = Date.now() + limit;
	for (;;) {
		const response = await fetch(url, init);
		const data = await response.json().catch(() => null);
		if (!isWaking(response.status, data) || Date.now() >= until) {
			return { response, data };
		}
		await pause(init?.signal);
	}
}

function pause(signal) {
	return new Promise((resolve, reject) => {
		const stop = () => {
			clearTimeout(timer);
			reject(new DOMException("Aborted", "AbortError"));
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", stop);
			resolve();
		}, WAKE_WAIT);
		if (signal?.aborted) stop();
		else signal?.addEventListener("abort", stop, { once: true });
	});
}
