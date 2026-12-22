const ENDPOINTS =
	/\/(chat\/completions|completions|responses|messages|models)$/i;
/** The whole host: "localhost.example.com" is not on this network. */
const LOCAL =
	/^(localhost|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|[\w-]+\.local)(?=[:/?#]|$)/i;

/**
 * The base address Kite needs, from whatever was pasted: with or without
 * https, "/v1" or the whole ".../v1/chat/completions" of a provider's docs.
 * @param {string} text
 * @returns {string}
 */
export default function tidyEndpoint(text) {
	let url = String(text || "").trim();
	if (!url) return "";
	if (!/^https?:\/\//i.test(url)) {
		url = `${LOCAL.test(url) ? "http" : "https"}://${url}`;
	}
	url = trimSlashes(url.split(/[?#]/)[0]);
	url = trimSlashes(url.replace(ENDPOINTS, ""));
	return /^https?:\/\/[^/]+$/i.test(url) ? `${url}/v1` : url;
}

/**
 * Where a server may answer, likeliest first: it can speak Chat Completions,
 * Responses (Codex) or Messages (Claude), below "/v1" or not.
 * @param {string} base
 * @param {string} model
 * @returns {Array<{api: "chat"|"responses"|"messages", base: string}>}
 */
export function routes(base, model) {
	const version = /\/v\d+[a-z]*$/i;
	const main = version.test(base) ? base : `${base}/v1`;
	const others = /claude/i.test(model)
		? ["messages", "responses"]
		: ["responses", "messages"];
	const list = [
		{ api: "chat", base },
		{ api: "chat", base: main },
		...others.map((api) => ({ api, base: main })),
		{ api: "chat", base: base.replace(version, "") },
	];
	return list.filter(
		(route, index) =>
			list.findIndex((o) => o.api === route.api && o.base === route.base) ===
			index,
	);
}

function trimSlashes(url) {
	return url.replace(/\/+$/, "");
}
