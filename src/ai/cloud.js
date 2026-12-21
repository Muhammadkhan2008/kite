import brand from "lib/brand";
import settings from "lib/settings";

const SESSION = "kite.cloud.session";
const STATUS = "kite.cloud.status";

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
	chosenModel,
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
	try {
		const value = JSON.parse(localStorage.getItem(SESSION) || "null");
		return value?.token ? value : null;
	} catch {
		return null;
	}
}

/** Plan, model and provider of the server, saved for offline display. */
export async function status() {
	const data = await call("GET", "/v1/status");
	localStorage.setItem(STATUS, JSON.stringify(data));
	return data;
}

/** @returns {{model?: string, models?: Array<{id: string, label: string}>, provider?: string, plan?: object}} */
export function cachedStatus() {
	try {
		return JSON.parse(localStorage.getItem(STATUS) || "{}");
	} catch {
		return {};
	}
}

/**
 * The model to ask Kite Cloud for: the user's pick while the server still
 * offers it, else the server's first model.
 * @param {string} [picked]
 */
export function chosenModel(picked) {
	const status = cachedStatus();
	const offered = (status.models || []).map((model) => model.id);
	if (picked && offered.includes(picked)) return picked;
	return status.model || offered[0] || "kite-cloud";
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
	let wait = Math.max(1, start.interval) * 1000;
	while (Date.now() < until) {
		await sleep(wait, signal);
		const data = await call("POST", "/v1/auth/token", {
			deviceCode: start.deviceCode,
		});
		if (data.pending) {
			if (data.interval) wait = data.interval * 1000;
			continue;
		}
		localStorage.setItem(
			SESSION,
			JSON.stringify({ token: data.token, login: data.user.login }),
		);
		await status().catch(() => {});
		return data.user;
	}
	throw new Error("The sign-in code expired. Start again.");
}

/** Account, plan and today's usage. */
export function me() {
	return call("GET", "/v1/me", null, true);
}

export async function signOut() {
	await call("POST", "/v1/signout", null, true).catch(() => {});
	localStorage.removeItem(SESSION);
}

/** Deletes the account and its usage ledger on the server. */
export async function deleteAccount() {
	await call("DELETE", "/v1/me", null, true);
	localStorage.removeItem(SESSION);
}

async function call(method, path, body, auth = false) {
	if (!isAvailable()) throw new Error("Kite Cloud is not available yet");
	const headers = { "Content-Type": "application/json" };
	if (auth) {
		const current = session();
		if (!current) throw new Error("Sign in to Kite Cloud first");
		headers.Authorization = `Bearer ${current.token}`;
	}
	let response;
	try {
		response = await fetch(`${url()}${path}`, {
			method,
			headers,
			body: body ? JSON.stringify(body) : undefined,
		});
	} catch {
		throw new Error("Kite Cloud could not be reached. Check your connection.");
	}
	const data = await response.json().catch(() => ({}));
	if (response.status === 401 && auth) localStorage.removeItem(SESSION);
	if (!response.ok) {
		throw Object.assign(
			new Error(
				data?.error?.message || `Kite Cloud answered ${response.status}`,
			),
			{ code: data?.error?.code, status: response.status },
		);
	}
	return data;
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
