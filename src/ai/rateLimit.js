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
	const header = Number(headers?.get?.("retry-after"));
	const said = TOLD_SECONDS.exec(message);
	const seconds = header || Number(said?.[1] || 0);
	// Groq and Gemini name billing and quota even when a few seconds are enough.
	if (seconds) return seconds <= longest ? Math.ceil(seconds) : 0;
	if (SPENT.test(message) || TOLD.test(message)) return 0;
	return WAITS[attempt - 1] || 0;
}

/** The status for a failure that came inside of an answer, without a code. */
export function isRateLimit(text) {
	return /rate.?limit|too many requests/i.test(text);
}
