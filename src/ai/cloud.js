import brand from "lib/brand";
import settings from "lib/settings";
import store from "./cloudStore";
import fetchAwake, { isWaking } from "./cloudWake";

/** Once the user is back in Kite, a request gets this long to be answered. */
const BACK_WAIT = 3000;
const USED_OF_LIMIT = /^(\d+)\/(\d+)$/;

/**
 * The Kite Cloud client: sign-in (a code the user approves in the browser),
 * account usage, and the session the agent uses instead of a provider key.
 * The session token lives only on this device, like provider keys.
 */
export default {
	url,
	isAvailable,
	session,
	status,
	cachedStatus,
	account,
	refresh,
	models,
	chosenModel,
	requestsLeft,
	noteUsage,
	stopRequest,
	onChange: store.onChange,
	startSignIn,
	finishSignIn,
	me,
	signOut,
	deleteAccount,
};

/** The Kite Cloud server, or "" while it is not set up (Coming soon). */
export function url() {
	const custom = String(settings.value.ai?.cloudUrl || "").trim();
	return (custom || brand.cloudUrl || "").replace(/\/+$/, "");
}

export function isAvailable() {
	return !!url();
}

/** @returns {{token: string, login: string}|null} */
export function session() {
	return store.session(url());
}

/** Plan, model and provider of the server, saved for offline display. */
export async function status() {
	const data = await call("GET", "/v1/status");
	store.status = data;
	return data;
}

/** @returns {{model?: string, models?: Array<{id: string, label: string}>, provider?: string, plan?: object}} */
export function cachedStatus() {
	return store.status;
}

/** The signed-in account's plan, models and use, as last heard. */
export function account() {
	return session() ? store.account : {};
}

/** Asks the server again; the account too when signed in. */
export async function refresh() {
	const data = await status();
	if (session()) await me();
	return data;
}

/** The models this user can pick: their plan's, else the server's. */
export function models() {
	return account().models || cachedStatus().models || [];
}

/**
 * The model to ask Kite Cloud for: the user's pick while the server still
 * offers it, else the server's first model.
 * @param {string} [picked]
 */
export function chosenModel(picked) {
	const offered = models().map((model) => model.id);
	if (picked && offered.includes(picked)) return picked;
	return offered[0] || cachedStatus().model || "kite-cloud";
}

/**
 * The day also ends when its tokens are used up, so this counts for how many
 * requests like today's they last.
 * @returns {number|null} requests left today, null when not known
 */
export function requestsLeft() {
	const usage = account().usage;
	if (!usage) return null;
	if (Date.parse(usage.resetAt) <= Date.now()) return usage.limitRequests;
	const { requests, limitRequests, tokens, limitTokens } = usage;
	const left = Math.max(0, limitRequests - requests);
	if (!tokens || !limitTokens) return left;
	const byTokens = Math.ceil(((limitTokens - tokens) * requests) / tokens);
	return Math.min(left, Math.max(0, byTokens));
}

/** Takes the "used/limit" of requests and of tokens a chat answer carries. */
export function noteUsage(header, tokenHeader) {
	const match = USED_OF_LIMIT.exec(header || "");
	const tokens = USED_OF_LIMIT.exec(tokenHeader || "");
	const known = account();
	if (!match || !known.usage) return;
	const now = new Date();
	const resetAt = new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
	).toISOString();
	store.account = {
		...known,
		usage: {
			...known.usage,
			requests: Number(match[1]),
			limitRequests: Number(match[2]),
			...(tokens && {
				tokens: Number(tokens[1]),
				limitTokens: Number(tokens[2]),
			}),
			resetAt,
		},
	};
}

/** Ends a running request on the server, so it is not finished for nothing. */
export async function stopRequest(key) {
	await call("POST", "/v1/chat/stop", { key }, true).catch(() => {});
}

/** @returns {Promise<{deviceCode: string, userCode: string, verificationUri: string, interval: number, expiresIn: number, method?: string}>} */
export function startSignIn() {
	return call("POST", "/v1/auth/device");
}

/**
 * Waits until the user approved the code in the browser, then keeps the session.
 * @param {{deviceCode: string, interval: number, expiresIn: number}} start
 * @param {AbortSignal} [signal]
 */
export async function finishSignIn(start, signal) {
	const until = Date.now() + start.expiresIn * 1000;
	const pace = (seconds) => Math.max(1, seconds || start.interval) * 1000;
	let wait = pace();
	while (Date.now() < until) {
		const turn = untilBack(signal);
		let data;
		try {
			await sleep(wait, turn.signal);
			turn.asks();
			const body = { deviceCode: start.deviceCode };
			const { signal: stop } = turn;
			data = await call("POST", "/v1/auth/token", body, false, 0, stop);
		} catch (error) {
			if (signal?.aborted) throw abortError();
			if (turn.signal.aborted) {
				wait = 0;
				continue;
			}
			// The phone is in the browser now: a lost connection or a server
			// that is starting must not end the sign-in. Ask again.
			if (!error.passing) throw error;
			wait = pace();
			continue;
		} finally {
			turn.end();
		}
		if (data.pending) {
			wait = pace(data.interval);
			continue;
		}
		store.saveSession({
			token: data.token,
			login: data.user.login,
			server: url(),
		});
		await refresh().catch(() => {});
		return data.user;
	}
	throw new Error("The sign-in code expired. Start again.");
}

/** Account, plan and today's usage. */
export async function me() {
	const data = await call("GET", "/v1/me", null, true);
	const { plan, models, usage } = data;
	store.account = { plan, models, usage };
	return data;
}

export async function signOut() {
	await call("POST", "/v1/signout", null, true).catch(() => {});
	store.forgetSession();
}

/** Deletes the account and its usage ledger on the server. */
export async function deleteAccount() {
	await call("DELETE", "/v1/me", null, true);
	store.forgetSession();
}

async function call(method, path, body, auth = false, wakeLimit, signal) {
	if (!isAvailable()) throw new Error("Kite Cloud is not available yet");
	const headers = { "Content-Type": "application/json" };
	if (auth) {
		const current = session();
		if (!current) throw new Error("Sign in to Kite Cloud first");
		headers.Authorization = `Bearer ${current.token}`;
	}
	let response;
	let data;
	try {
		const init = {
			method,
			headers,
			body: body ? JSON.stringify(body) : undefined,
			signal,
		};
		({ response, data } = await fetchAwake(`${url()}${path}`, init, wakeLimit));
	} catch {
		throw Object.assign(
			new Error("Kite Cloud could not be reached. Check your connection."),
			{ passing: true },
		);
	}
	if (response.status === 401 && auth) store.forgetSession();
	if (!response.ok) {
		const passing = isWaking(response.status, data);
		throw Object.assign(
			new Error(
				data?.error?.message ||
					(passing
						? "Kite Cloud did not start. Try again in a minute."
						: `Kite Cloud answered ${response.status}`),
			),
			{ code: data?.error?.code, status: response.status, passing },
		);
	}
	return data || {};
}

/**
 * One turn of waiting. It ends when the user is back from the browser: what
 * Android froze in the background can hang for more than a minute. A request
 * gets a moment more, the server hands a session out only once.
 * @param {AbortSignal} [signal]
 */
function untilBack(signal) {
	const turn = new AbortController();
	let timer;
	const stop = () => turn.abort();
	const back = () => {
		timer = setTimeout(stop, asked ? BACK_WAIT : 0);
	};
	let asked = false;
	document.addEventListener("resume", back);
	signal?.addEventListener("abort", stop);
	return {
		signal: turn.signal,
		asks() {
			asked = true;
		},
		end() {
			clearTimeout(timer);
			document.removeEventListener("resume", back);
			signal?.removeEventListener("abort", stop);
		},
	};
}

function sleep(ms, signal) {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(abortError());
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				reject(abortError());
			},
			{ once: true },
		);
	});
}

function abortError() {
	return Object.assign(new Error("Cancelled"), { name: "AbortError" });
}
