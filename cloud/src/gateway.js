/**
 * ApiDoct: the gateway that keeps the providers' keys, picks one for every
 * request and counts its limits. When it is set, Kite Cloud asks only
 * ApiDoct, and the founder console manages it from here.
 *
 *   APIDOCT_URL           its address
 *   APIDOCT_KEY           opens its chat API
 *   APIDOCT_ADMIN_TOKEN   opens its management API (MANAGEMENT_TOKEN there)
 */
import { originOf } from "./adminProviders.js";

export const GATEWAY_ID = "apidoct";
/** ApiDoct's own choice of the best model that has room. */
export const AUTO = "auto";
/** A free host puts a service to sleep after 15 quiet minutes. */
const AWAKE_MS = 10 * 60 * 1000;
const WAKE_TRIES = 18;
const TRY_AGAIN_MS = 5 * 1000;
const PING_MS = 60 * 1000;
const MANAGE_MS = 90 * 1000;

/**
 * @param {{env: Record<string, string>, settings: any, fetch: typeof fetch, now: () => number, pause: (ms: number) => Promise<void>}} deps
 * @returns {null | {provider: () => Promise<object>, manage: Function, models: Function, wakeEarly: () => void}}
 */
export default function gatewayOf({ env, settings, fetch: send, now, pause }) {
	const origin = originOf(env.APIDOCT_URL);
	if (!origin || !env.APIDOCT_KEY) return null;
	let heardAt = 0;
	return { provider, manage, models, wakeEarly };

	/** ApiDoct as the pool's only provider. It counts the limits itself. */
	async function provider() {
		const { gatewayModels } = await settings.get();
		const ids = gatewayModels.length ? gatewayModels : [AUTO];
		return {
			id: GATEWAY_ID,
			name: "ApiDoct",
			baseUrl: `${origin}/v1`,
			key: env.APIDOCT_KEY,
			keyHint: env.APIDOCT_KEY.slice(-4),
			models: ids.map((id) => ({ id, upstream: id })),
			rpm: 0,
			concurrency: 0,
			dailyTokens: 0,
			priority: 1,
			enabled: true,
			isGateway: true,
			wake,
		};
	}

	/** The models it can use now, for the founder to pick from. */
	async function models() {
		const { data } = await call(`${origin}/v1/models`, env.APIDOCT_KEY);
		return (data || []).map(({ id, context_window }) => ({ id, context: context_window || 0 }));
	}

	/** One call to its management API; its own words when it refuses. */
	function manage(method, path, body) {
		return call(`${origin}/api/${path}`, env.APIDOCT_ADMIN_TOKEN, method, body);
	}

	async function call(url, token, method = "GET", body) {
		if (!token) throw refusal("APIDOCT_ADMIN_TOKEN is not set on the server.", 503);
		const ask = () =>
			send(url, {
				method,
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
				body: body ? JSON.stringify(body) : undefined,
				signal: AbortSignal.timeout(MANAGE_MS),
			});
		let response = await ask().catch(() => null);
		if (isAsleep(response) && (await wake())) response = await ask().catch(() => null);
		const data = await response?.json().catch(() => null);
		if (!response || !data) throw refusal("ApiDoct did not answer. Try again in a minute.", 502);
		heardAt = now();
		if (!response.ok) throw refusal(wordsOf(data) || `ApiDoct answered ${response.status}.`, 400);
		return data;
	}

	/** Lets it start while the user still writes the first message. */
	function wakeEarly() {
		if (now() - heardAt < AWAKE_MS) return;
		heardAt = now();
		ping().then((isUp) => {
			if (!isUp) heardAt = 0;
		});
	}

	/** Waits for a service that starts. */
	async function wake(signal) {
		for (let tried = 0; tried < WAKE_TRIES && !signal?.aborted; tried++) {
			if (await ping()) {
				heardAt = now();
				return true;
			}
			await pause(TRY_AGAIN_MS);
		}
		return false;
	}

	async function ping() {
		const response = await send(`${origin}/api/ping`, {
			signal: AbortSignal.timeout(PING_MS),
		}).catch(() => null);
		return Boolean(response?.ok);
	}
}

/** The host answers itself, without JSON, while the service is not there. */
export function isAsleep(response) {
	if (!response) return true;
	const isJson = /json/.test(response.headers.get("content-type") || "");
	// The host's "Just a moment" page in front of a server that is down.
	if (response.headers.get("cf-mitigated") === "challenge") return true;
	return [502, 503, 504].includes(response.status) && !isJson;
}

/** Its list of everything it tried names keys and accounts: not for users. */
export function withoutTrail(message) {
	return message.replace(/ ?Attempt trail:.*?(?= Last error:|$)/s, "");
}

function wordsOf(data) {
	const words = data.error?.message || data.error || data.message;
	return typeof words === "string" ? words.slice(0, 300) : "";
}

function refusal(message, status) {
	return Object.assign(new Error(message), { status });
}
