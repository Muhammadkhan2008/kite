/**
 * Kite Cloud's settings the owner changes on /admin: the plan, per-model
 * daily limits, sign-ups, maintenance and an announcement. Stored values
 * win over the server's env defaults. Cached for a few seconds.
 */

const CACHE_MS = 5000;

/** Every setting, with its env default and how to clean a new value. */
export const FIELDS = {
	planName: { env: "PLAN_NAME", fallback: "Free", clean: text(30) },
	dailyRequests: { env: "DAILY_REQUESTS", fallback: 150, clean: count },
	dailyTokens: { env: "DAILY_TOKENS", fallback: 1500000, clean: count },
	// Never 0: providers refuse an answer of 0 tokens.
	maxOutputTokens: { env: "MAX_OUTPUT_TOKENS", fallback: 8192, clean: (value) => Math.max(256, count(value)) },
	modelLimits: { fallback: {}, clean: modelLimits },
	signupsOpen: { fallback: true, clean: (value) => value !== false },
	maintenance: { fallback: "", clean: text(300) },
	announcement: { fallback: "", clean: text(500) },
};

/**
 * @param {{store: any, env: Record<string, string>, now: () => number}} deps
 */
export default function settingsOf({ store, env, now }) {
	let cached = null;
	let cachedAt = 0;
	return { get, save };

	async function get() {
		if (cached && now() - cachedAt < CACHE_MS) return cached;
		const stored = (await store.getSettings?.()) || {};
		cached = merge(env, stored);
		cachedAt = now();
		return cached;
	}

	/**
	 * Saves the fields given, cleaned; returns the full settings.
	 * @param {Record<string, unknown>} input
	 */
	async function save(input) {
		const stored = (await store.getSettings?.()) || {};
		for (const [key, field] of Object.entries(FIELDS)) {
			if (!(key in input)) continue;
			// An emptied number box keeps the old value; it never means 0.
			const blank = input[key] === "" || input[key] === null;
			if (blank && typeof field.fallback === "number") continue;
			stored[key] = field.clean(input[key]);
		}
		await store.saveSettings(stored);
		cached = null;
		return get();
	}
}

/** Env defaults overlaid with stored values. */
export function merge(env, stored) {
	const result = {};
	for (const [key, field] of Object.entries(FIELDS)) {
		const fromEnv = field.env && env[field.env] !== undefined && env[field.env] !== "";
		const base = fromEnv ? field.clean(env[field.env]) : field.fallback;
		result[key] = key in stored ? field.clean(stored[key]) : base;
	}
	return result;
}

function text(max) {
	return (value) =>
		String(value ?? "")
			.replace(/[\u0000-\u0008\u000b-\u001f]/g, "")
			.trim()
			.slice(0, max);
}

export function count(value) {
	const number = Math.floor(Number(value) || 0);
	return Math.max(0, Math.min(number, 1e12));
}

/** {"model-id": requestsPerUserPerDay}; 0 or blank removes the limit. */
function modelLimits(value) {
	const result = {};
	const entries =
		typeof value === "string"
			? value.split(/[\n,]+/).map((line) => line.split("="))
			: Object.entries(value || {});
	for (const [id, limit] of entries) {
		const key = String(id || "").trim();
		const amount = count(limit);
		if (key && /^[\w.:/@+-]{1,120}$/.test(key) && amount) result[key] = amount;
	}
	return result;
}
