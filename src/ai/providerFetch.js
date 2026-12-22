import brand from "lib/brand";

const CONNECT_TIMEOUT = 30_000;
/** A thinking model may stay silent for minutes before its first byte. */
export const READ_TIMEOUT = 10 * 60_000;

/**
 * Sends a request to the user's own provider through the phone's HTTP client.
 * The web view would add an Origin and block every server that does not allow
 * it (CORS), which many OpenAI-compatible servers, relays and computers on
 * the local network do not. Kite Cloud allows it and keeps using fetch.
 * @param {import("./providers").AiProvider} provider
 * @param {string} url
 * @param {RequestInit} [init] body: text only
 * @returns {Promise<Response>}
 */
export default function providerFetch(provider, url, init = {}) {
	const native = globalThis.system?.httpStream;
	if (provider.cloud || typeof native !== "function") return fetch(url, init);
	const { method = "GET", headers, body, signal, followRedirects } = init;
	return native(url, {
		method,
		headers: { "user-agent": userAgent(), ...headers },
		...(body === undefined ? {} : { body }),
		signal,
		...(followRedirects === false && { followRedirects }),
		connectTimeout: CONNECT_TIMEOUT,
		readTimeout: READ_TIMEOUT,
	});
}

function userAgent() {
	const version = globalThis.BuildInfo?.version;
	return `${brand.name}${version ? `/${version}` : ""} (Android)`;
}
