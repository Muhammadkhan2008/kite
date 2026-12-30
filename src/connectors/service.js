import providerFetch from "ai/providerFetch";

const LONGEST = 30_000;
const PATIENCE = 60_000;
const HIDDEN = "•••";

/**
 * One request to a service with the user's login. The login only goes to the
 * service's own address and never comes back to the model.
 * @param {{connector: import("./catalogue").Connector, values: Record<string, string>}} connection
 * @param {{method?: string, path: string, body?: object}} request
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ok: boolean, status: number, text: string}>}
 */
export async function callService({ connector, values }, request, signal) {
	const { method = "GET", path, body } = request;
	const url = addressOf(connector.base || values.base, values, path);
	const headers = {
		accept: "application/json",
		...(connector.headers?.(values) || {
			authorization: `Bearer ${values.token}`,
		}),
		...(body && { "content-type": "application/json" }),
	};
	const timer = new AbortController();
	const late = setTimeout(() => timer.abort(), PATIENCE);
	const stop = () => timer.abort();
	signal?.addEventListener("abort", stop, { once: true });
	try {
		const response = await providerFetch({}, url, {
			method,
			headers,
			...(body && { body: JSON.stringify(body) }),
			signal: timer.signal,
		});
		const text = readable(await response.text(), values, connector);
		// Slack and Telegram say 200 and "ok": false.
		const isRefused = /^\s*\{\s*"ok"\s*:\s*false/.test(text);
		return {
			ok: response.ok && !isRefused,
			status: response.status,
			text,
		};
	} catch (error) {
		if (timer.signal.aborted && !signal?.aborted) {
			throw new Error(`${connector.name} did not answer in a minute`);
		}
		throw new Error(hide(error?.message || String(error), values, connector), {
			cause: error?.name === "AbortError" ? error : undefined,
		});
	} finally {
		clearTimeout(late);
		signal?.removeEventListener("abort", stop);
	}
}

/** The path is the model's: it must stay below the service's address. */
function addressOf(base, { token }, path) {
	const start = base.replace("{token}", token);
	const clean = String(path || "").trim();
	const given = clean.startsWith(`${start}/`)
		? clean
		: `${start}/${clean.replace(/^\/+/, "")}`;
	const url = new URL(given);
	const top = new URL(start);
	const below = top.pathname.replace(/\/+$/, "");
	const isInside =
		url.origin === top.origin && url.pathname.startsWith(`${below}/`);
	if (!isInside || /^[a-z]+:/i.test(clean.replace(start, ""))) {
		throw new Error(
			"path must be a path of this service, such as /projects, not another address",
		);
	}
	return url.href;
}

function readable(text, values, connector) {
	const clean = hide(text, values, connector);
	return clean.length > LONGEST
		? `${clean.slice(0, LONGEST)}\n… (${clean.length - LONGEST} more letters. Ask for less, with a limit or a filter)`
		: clean;
}

function hide(text, values, { fields = [] }) {
	const open = new Set(fields.filter((it) => it.isOpen).map(({ key }) => key));
	let clean = text;
	for (const [key, value] of Object.entries(values)) {
		if (!open.has(key) && value?.length > 5) {
			clean = clean.replaceAll(value, HIDDEN);
		}
	}
	return clean;
}
