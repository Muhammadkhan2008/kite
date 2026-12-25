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
	planNote: { fallback: "", clean: text(120) },
	upgradeEmail: { fallback: "", clean: email },
	plans: { fallback: [], clean: plans },
	/** What users may pick from the gateway; empty: only its own choice. */
	gatewayModels: { fallback: [], clean: modelIds },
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
		const changed = {};
		for (const [key, field] of Object.entries(FIELDS)) {
			if (!(key in input)) continue;
			// An emptied number box keeps the old value; it never means 0.
			const blank = input[key] === "" || input[key] === null;
			if (blank && typeof field.fallback === "number") continue;
			changed[key] = field.clean(input[key]);
		}
		await store.saveSettings(changed);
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

function email(value) {
	const address = String(value ?? "").trim();
	return /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(address) ? address.slice(0, 120) : "";
}

export function count(value) {
	const number = Math.floor(Number(value) || 0);
	return Math.max(0, Math.min(number, 1e12));
}

/** @param {string[]|string} value names in a list or a text */
function modelIds(value) {
	const names = (Array.isArray(value) ? value : String(value || "").split(/[\s,]+/))
		.map((name) => String(name).trim())
		.filter((name) => /^[\w.:/@+-]{1,120}$/.test(name));
	return [...new Set(names)].slice(0, 200);
}

/**
 * Extra plans the founder gives to users (no payments: a plan is only a
 * set of limits). The default plan is the top-level fields, id "".
 * @returns {Array<{id: string, name: string, dailyRequests: number, dailyTokens: number, maxOutputTokens: number, models: string[], note: string}>}
 */
function plans(value) {
	const list = Array.isArray(value) ? value : [];
	const seen = new Set();
	const result = [];
	for (const item of list.slice(0, 20)) {
		const id = String(item?.id || "")
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9-]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 30);
		if (!id || seen.has(id)) continue;
		seen.add(id);
		result.push({
			id,
			name: text(30)(item.name) || id,
			dailyRequests: count(item.dailyRequests),
			dailyTokens: count(item.dailyTokens),
			maxOutputTokens: Math.max(256, count(item.maxOutputTokens)),
			models: modelIds(item.models).slice(0, 50),
			note: text(120)(item.note),
		});
	}
	return result;
}

/**
 * The plan a user is on: their own plan when it still exists, else the
 * default plan from the settings. `models` empty means every model.
 * @param {{plan?: string}} user
 * @param {Record<string, any>} current
 */
export function planOf(user, current) {
	const own = user?.plan ? current.plans.find((plan) => plan.id === user.plan) : null;
	return (
		own || {
			id: "",
			name: current.planName,
			dailyRequests: current.dailyRequests,
			dailyTokens: current.dailyTokens,
			maxOutputTokens: current.maxOutputTokens,
			models: [],
			note: current.planNote,
		}
	);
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
