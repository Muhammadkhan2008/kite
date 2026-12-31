import brand from "lib/brand";
import packed from "./packed";

const CONNECT_TIMEOUT = 30_000;
/** A thinking model may stay silent for minutes before its first byte. */
export const READ_TIMEOUT = 10 * 60_000;
const REDIRECTS = [301, 302, 303, 307, 308];
const MAX_MOVES = 3;
/** Code of the error for a server that sends Kite to another one. */
export const MOVED = "moved";

/**
 * Sends a request to the user's own provider through the phone's HTTP client.
 * The web view would add an Origin and block every server that does not allow
 * it (CORS), which many OpenAI-compatible servers, relays and computers on
 * the local network do not. Kite Cloud allows it and keeps using fetch.
 *
 * The key is for this server only. When the server sends Kite to another one,
 * the user decides; on the same one the request goes on as it was, because
 * the phone's client would turn a POST into a GET.
 * @param {import("./providers").AiProvider} provider
 * @param {string} url
 * @param {RequestInit} [init] body: text only
 * @returns {Promise<Response>}
 */
export default async function providerFetch(provider, url, init = {}) {
	const native = globalThis.system?.httpStream;
	if (provider.cloud && init.body) return fetch(url, await packed(init));
	if (provider.cloud || typeof native !== "function") return fetch(url, init);
	const { method = "GET", headers, body, signal } = init;
	const options = {
		method,
		headers: { "user-agent": userAgent(), ...headers },
		...(body === undefined ? {} : { body }),
		signal,
		followRedirects: false,
		connectTimeout: CONNECT_TIMEOUT,
		readTimeout: READ_TIMEOUT,
	};
	let address = url;
	for (let moves = 0; ; moves++) {
		const response = await native(address, options);
		const next = REDIRECTS.includes(response.status)
			? response.headers.get("location")
			: "";
		if (!next || moves === MAX_MOVES) return response;
		response.body?.cancel().catch(() => {});
		address = moved(new URL(address), new URL(next, address));
	}
}

function moved(from, to) {
	const isSafer =
		to.hostname === from.hostname &&
		from.protocol === "http:" &&
		to.protocol === "https:";
	if (to.origin === from.origin || isSafer) return to.href;
	throw Object.assign(
		new Error(
			`The server moved to ${to.origin}. Enter that address if you trust it.`,
		),
		{ code: MOVED },
	);
}

function userAgent() {
	const version = globalThis.BuildInfo?.version;
	return `${brand.name}${version ? `/${version}` : ""} (Android)`;
}
