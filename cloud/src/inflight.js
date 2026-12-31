/**
 * Chat requests being answered right now, in this server's memory.
 *
 * - The same request sent twice (a phone that lost its connection retries
 *   with the same Idempotency-Key) runs once: the second one waits for, or
 *   gets, the first one's answer. An answer is kept for a minute.
 * - Requests that are still running count toward the daily limit, so many
 *   sent at once cannot pass it.
 * - Stop in the app ends the request at the provider too.
 */

const KEEP_MS = 60 * 1000;
const KEY = /^[\w-]{8,80}$/;

/** @param {{now: () => number}} deps */
export default function inflight({ now }) {
	const jobs = new Map();
	const running = new Map();
	return { once, cancel, begin, end, before };

	/**
	 * Runs `work` once per user and key.
	 * @param {string} userId
	 * @param {string|null} key
	 * @param {(signal: AbortSignal) => Promise<Response>} work
	 */
	async function once(userId, key, work) {
		for (const [id, job] of jobs) if (job.until < now()) jobs.delete(id);
		const id = KEY.test(key || "") ? `${userId} ${key}` : "";
		const old = id && jobs.get(id);
		if (old) return (await old.answer).clone();
		const controller = new AbortController();
		const answer = work(controller.signal);
		if (!id) return answer;
		const job = { answer, controller, until: Infinity };
		jobs.set(id, job);
		try {
			const response = await answer;
			// Only an answer is worth repeating; a failure may be tried again.
			if (response.ok) job.until = now() + KEEP_MS;
			else jobs.delete(id);
			return response.clone();
		} catch (error) {
			jobs.delete(id);
			throw error;
		}
	}

	/** Stops a running request; says whether there was one. */
	function cancel(userId, key) {
		const job = jobs.get(`${userId} ${key}`);
		if (!job || job.until !== Infinity) return false;
		job.controller.abort();
		return true;
	}

	/** Marks a request of the user as running, with the most it may use. */
	function begin(userId, model, tokens = 0) {
		const ticket = { userId, model, tokens, done: false };
		if (!running.has(userId)) running.set(userId, new Set());
		running.get(userId).add(ticket);
		return ticket;
	}

	/** The request is in the ledger (or failed): it no longer counts here. */
	function end(ticket) {
		ticket.done = true;
		const mine = running.get(ticket.userId);
		mine?.delete(ticket);
		if (!mine?.size) running.delete(ticket.userId);
	}

	/** The user's requests that began before this one and still run. */
	function before(ticket) {
		const list = [];
		for (const other of running.get(ticket.userId) || []) {
			if (other === ticket) break;
			list.push(other);
		}
		return list;
	}
}
