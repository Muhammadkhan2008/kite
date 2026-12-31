/**
 * Kite Cloud's model providers: many OpenAI-compatible endpoints and keys,
 * each with its own limits. A request for a model goes to the first
 * provider (by priority) that serves it and has room: requests per minute,
 * requests at once and tokens per day. A refused key is skipped for a while,
 * and so is a model that is busy or fails there; the provider's other models
 * go on. The next provider is tried, so users see one service.
 *
 * Providers come from the store (added on the admin page, keys encrypted)
 * and, for a quick start, from UPSTREAM_URL / UPSTREAM_KEY / MODEL. With an
 * ApiDoct gateway (gateway.js) that one is the only provider.
 */

import { learn, readAnswer, speak } from "./dialect.js";
import { isAsleep, withoutTrail } from "./gateway.js";
import { pack } from "./packed.js";

const CACHE_MS = 15 * 1000;
const MINUTE = 60 * 1000;
const COOL_BUSY = MINUTE;
const COOL_FAILING = 30 * 1000;
const COOL_REFUSED = 10 * MINUTE;
/** When a place gets free after a running answer is not known. */
const NEXT_TRY = 5 * 1000;
const FIREWALL =
	"A firewall in front of the model's server stopped this request because of a text in the chat, for example an attack or an address in code. Start a new chat without that part.";
const TOLD_SECONDS =
	/(?:(?:retry|again) (?:in|after)|resets?(?: in)?) ~?(\d+(?:\.\d+)?) ?s/i;
/** Longer than any normal answer; then the model counts as failing. */
const ANSWER_MS = 3 * MINUTE;

/**
 * @typedef {object} Provider
 * @property {string} id
 * @property {string} name
 * @property {string} baseUrl
 * @property {string} [key] plain key (environment provider only)
 * @property {string} [keyEnc] sealed key (stored providers)
 * @property {Array<{id: string, upstream: string}>} models
 * @property {number} rpm requests per minute, 0 = no limit
 * @property {number} concurrency requests at once, 0 = no limit
 * @property {number} dailyTokens tokens per UTC day, 0 = no limit
 * @property {number} priority lower goes first
 * @property {boolean} enabled
 */

/**
 * @param {{store: any, box: ReturnType<import("./secretBox.js").default>, env: Record<string, string>, fetch: typeof fetch, now: () => number, gateway?: any}} deps
 */
export default function providerPool({ store, box, env, fetch: send, now, gateway = null }) {
	const live = new Map();
	let cache = null;
	let cachedAt = 0;

	return { all, configured, models, complete, ask, health, forget };

	/** @returns {Promise<Provider[]>} enabled providers, best first */
	async function all() {
		if (gateway) return [await gateway.provider()];
		if (!cache || now() - cachedAt > CACHE_MS) {
			const stored = (await store.listProviders?.()) || [];
			const list = stored.filter((provider) => provider.enabled);
			if (env.UPSTREAM_URL && env.UPSTREAM_KEY && env.MODEL) {
				list.push({
					id: "env",
					name: env.PROVIDER_NAME || "Default",
					baseUrl: env.UPSTREAM_URL,
					key: env.UPSTREAM_KEY,
					models: [{ id: env.MODEL, upstream: env.MODEL }],
					rpm: 0,
					concurrency: 0,
					dailyTokens: 0,
					priority: 1000,
					enabled: true,
				});
			}
			cache = list.sort((a, b) => a.priority - b.priority);
			cachedAt = now();
		}
		return cache;
	}

	/** Also the ones that are turned off, for the console. */
	async function configured() {
		return gateway ? all() : store.listProviders();
	}

	/** The models users can pick, in provider priority order. */
	async function models() {
		const seen = new Map();
		for (const provider of await all()) {
			for (const model of provider.models) {
				if (!seen.has(model.id)) seen.set(model.id, { id: model.id, label: model.id });
			}
		}
		return [...seen.values()];
	}

	/**
	 * @param {object} body the chat request, without model
	 * @param {string} modelId
	 * @param {number} dayStart
	 * @param {AbortSignal} [signal] ends the request when the user stops it
	 * @returns {Promise<{data?: any, error?: {status: number, message: string}, providerId?: string}>}
	 */
	async function complete(body, modelId, dayStart, signal) {
		let busy = false;
		let isDown = false;
		let missing = null;
		let wait = Infinity;
		for (const provider of await all()) {
			const model = provider.models.find((item) => item.id === modelId);
			if (!model) continue;
			const { state, full } = await takePlace(provider, model.upstream, dayStart);
			if (!state) {
				busy = true;
				wait = Math.min(wait, full);
				continue;
			}
			try {
				const result = await ask(provider, { ...body, model: model.upstream }, signal);
				if (signal?.aborted) return { providerId: provider.id };
				if (result.data) return { data: { ...result.data, model: modelId }, providerId: provider.id };
				if (result.error?.status === 404) {
					missing ||= { error: result.error, providerId: provider.id };
					continue;
				}
				if (result.retry) {
					isDown ||= Boolean(provider.isGateway && result.asleep);
					const pause = { until: now() + result.retry, reason: result.reason };
					// The gateway rests its keys itself: what it refuses one user may
					// work for the next.
					if (provider.isGateway) state.trouble = { reason: result.reason, at: now() };
					else if (result.whole) state.pause = pause;
					else state.paused.set(model.upstream, pause);
					if (result.reason === "busy") {
						busy = true;
						wait = Math.min(wait, result.retry);
					}
					continue;
				}
				return { error: result.error, providerId: provider.id };
			} finally {
				state.active--;
			}
		}
		// Only when no other provider of this model could be asked later.
		if (missing && !busy) return missing;
		return {
			error: {
				status: 503,
				message: busy
					? "Kite Cloud is busy right now. Try again in a minute."
					: isDown
						? "The server with Kite Cloud's models did not start. Try again in a few minutes, or use your own API key."
						: "Kite Cloud cannot use this model right now. Try again later.",
				...(Number.isFinite(wait) ? { retryAfter: Math.max(1, Math.ceil(wait / 1000)) } : {}),
			},
		};
	}

	/**
	 * One question to one provider, asked again in the way it wants when it
	 * refuses the usual one. Says whether the next provider should be tried.
	 */
	async function ask(provider, body, signal) {
		const timeout = AbortSignal.timeout(ANSWER_MS);
		const { dialects } = stateOf(provider.id);
		let dialect = dialects.get(body.model) || {};
		const tried = new Set();
		let isAwake = !provider.wake;
		for (;;) {
			tried.add(JSON.stringify(dialect));
			const result = await call(provider, speak(body, dialect), signal, timeout);
			if (result.asleep && !isAwake) {
				isAwake = await provider.wake(signal);
				if (isAwake) continue;
			}
			if (result.data) dialects.set(body.model, dialect);
			const next = result.refused && learn(result.refused, dialect);
			if (!next || tried.has(JSON.stringify(next)) || signal?.aborted) return result;
			dialect = next;
		}
	}

	async function call(provider, body, signal, timeout) {
		let response;
		let text;
		try {
			const key = provider.key ?? (await box.open(provider.keyEnc));
			const json = JSON.stringify(body);
			// Not every provider unpacks what it gets; ApiDoct does.
			const packed = provider.isGateway ? await pack(json) : { body: json };
			response = await send(`${provider.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${key}`,
					"Content-Type": "application/json",
					...packed.headers,
				},
				body: packed.body,
				signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
			});
			text = await response.text();
		} catch {
			return timeout.aborted
				? { retry: COOL_FAILING, reason: "too slow" }
				: { retry: COOL_FAILING, reason: "unreachable", whole: true, asleep: true };
		}
		// An unreadable answer counts as a failing provider.
		const data = readAnswer(text);
		if (response.ok && Array.isArray(data?.choices)) return { data };
		const status = response.status;
		const refused = String(data?.error?.metadata?.raw || data?.error?.message || data?.message || "");
		const asleep = isAsleep(response);
		if (status === 429 && !asleep) return { retry: retryAfter(response, refused), reason: "busy" };
		// A page instead of an answer: a firewall in front of the provider did not
		// like this text. The key is fine, and so are the requests of others.
		if (status === 403 && !data) {
			return { refused, error: { status: 400, message: FIREWALL } };
		}
		if (status === 401 || (status === 403 && !isFlagged(data?.error))) {
			return { retry: COOL_REFUSED, reason: "key refused", whole: true };
		}
		if (status === 402) return { retry: COOL_REFUSED, reason: "out of credit" };
		if (status >= 500 || response.ok || asleep) {
			return { retry: COOL_FAILING, reason: `failing (${status})`, refused, asleep };
		}
		return {
			refused,
			error: { status, message: redact(withoutTrail(String(data?.error?.message || ""))) || `The model provider answered ${status}.` },
		};
	}

	/**
	 * Takes a place for this model at this provider.
	 * @returns {Promise<{state?: any, full?: number}>} full: no place, and for how
	 *   many ms, as far as that is known
	 */
	async function takePlace(provider, upstream, dayStart) {
		if (provider.dailyTokens && store.providerTokensSince) {
			const used = await store.providerTokensSince(provider.id, dayStart);
			if (used >= provider.dailyTokens) return { full: Infinity };
		}
		// Nothing may be waited for from here to taking the place: requests
		// that arrive together would all see the same free place.
		const state = stateOf(provider.id);
		const pause = pauseOf(state, upstream);
		if (pause) return { full: pause.until - now() };
		if (provider.concurrency && state.active >= provider.concurrency) return { full: NEXT_TRY };
		state.times = state.times.filter((time) => time > now() - MINUTE);
		if (provider.rpm && state.times.length >= provider.rpm) {
			return { full: state.times.at(-provider.rpm) + MINUTE - now() };
		}
		state.active++;
		state.times.push(now());
		return { state };
	}

	/** Why nothing goes to this model now: the provider's pause, or its own. */
	function pauseOf(state, upstream) {
		return [state.pause, state.paused.get(upstream)].find((pause) => pause?.until > now());
	}

	/** What a provider is doing now, for the admin page. */
	function health({ id, models: served }) {
		const state = stateOf(id);
		const resting = served.filter((model) => pauseOf(state, model.upstream));
		const pause = resting.length ? pauseOf(state, resting[0].upstream) : null;
		const names = resting.map((model) => model.id).join(", ");
		const isPart = resting.length < served.length;
		const isTroubled = state.trouble?.at > now() - MINUTE;
		return {
			active: state.active,
			lastMinute: state.times.filter((time) => time > now() - MINUTE).length,
			pausedFor: pause ? Math.max(1, Math.round((pause.until - now()) / 1000)) : 0,
			reason: pause
				? `${pause.reason}${isPart ? ` (only ${names})` : ""}`
				: isTroubled
					? state.trouble.reason
					: "",
		};
	}

	function forget(id) {
		cache = null;
		if (id) live.delete(id);
	}

	function stateOf(id) {
		if (!live.has(id)) {
			live.set(id, { active: 0, times: [], pause: null, paused: new Map(), dialects: new Map() });
		}
		return live.get(id);
	}
}

/** The words of one user were refused, not the key. */
function isFlagged(error) {
	return (
		Boolean(error?.metadata?.reasons || error?.metadata?.flagged_input) ||
		/flagged|moderation|content.?(policy|filter)/i.test(`${error?.code} ${error?.type} ${error?.message}`)
	);
}

/** A provider's error text without key or account ids. */
function redact(message) {
	return String(message || "")
		.replace(/\b(sk|key|org|proj|acct|user)[-_][\w-]{6,}/gi, "…")
		.slice(0, 500);
}

/**
 * How long a busy provider wants to be left alone. Gateways name the seconds in
 * their words, next to a header that can be minutes too long.
 */
function retryAfter(response, message) {
	const seconds = [response.headers.get("retry-after"), TOLD_SECONDS.exec(message)?.[1]]
		.map(Number)
		.filter((it) => it > 0);
	return seconds.length ? Math.min(...seconds, 600) * 1000 : COOL_BUSY;
}
