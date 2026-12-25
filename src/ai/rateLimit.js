/** Seconds between the tries at a provider that is only crowded. */
const WAITS = [5, 15, 30];
/** The user can wait this long without asking what is going on. */
export const QUIET_WAIT = 20;
/** A limit per minute is over by then. The agent waits it out and says so. */
export const MINUTE_WAIT = 60;
const SPENT = /quota|credit|billing|balance|per.?day|daily|month/i;
const TOLD = /(?:retry|again) (?:in|after) /i;
const TOLD_SECONDS =
	/(?:(?:retry|again) (?:in|after)|resets?(?: in)?) ~?(\d+(?:\.\d+)?) ?s/i;

/**
 * Seconds to wait before sending a rate-limited (429) request again.
 * @param {number} status
 * @param {Headers} [headers]
 * @param {string} message what the provider said
 * @param {{attempt?: number, longest?: number}} [options] attempt counts from 1
 * @returns {number} 0 when waiting does not help, or takes too long
 */
export default function rateLimitWait(
	status,
	headers,
	message,
	{ attempt = 1, longest = QUIET_WAIT } = {},
) {
	if (status !== 429) return 0;
	// A gateway's header can be minutes too long next to the seconds it names.
	const told = [headers?.get?.("retry-after"), TOLD_SECONDS.exec(message)?.[1]]
		.map(Number)
		.filter((it) => it > 0);
	// Groq and Gemini name billing and quota even when a few seconds are enough.
	if (told.length) {
		const seconds = Math.ceil(Math.min(...told));
		return seconds <= longest ? seconds : 0;
	}
	if (SPENT.test(message) || TOLD.test(message)) return 0;
	return WAITS[attempt - 1] || 0;
}

/** Kite Cloud says in its answer when it has room again. */
export function cloudWait(error) {
	const seconds = Math.ceil(Number(error?.retryAfter) || 0);
	return seconds <= MINUTE_WAIT ? seconds : 0;
}

/** The status for a failure that came inside of an answer, without a code. */
export function isRateLimit(text) {
	return /rate.?limit|too many requests/i.test(text);
}
