import providerFetch from "./providerFetch";

/** Models that do not write text. */
const OTHER =
	/embed|whisper|tts|dall-?e|image|moderation|rerank|transcri|realtime|audio|veo|sora/i;
const LIST_WAIT = 12_000;
const CACHE_KEY = "ai.openrouter.toolModels";
const CACHE_MS = 6 * 60 * 60 * 1000;

/**
 * OpenRouter models that accept tool calls, which the agent needs. Free
 * models come first. Cached for a few hours.
 * @param {string} baseUrl
 * @returns {Promise<Array<{id: string, name: string, free: boolean}>>}
 */
export async function openRouterToolModels(baseUrl) {
	const cached = readCache();
	if (cached) return cached;
	const response = await fetch(`${baseUrl}/models?supported_parameters=tools`);
	if (!response.ok) throw new Error(`${response.status}`);
	const data = await response.json();
	const models = (data?.data || [])
		.filter((model) => model?.id)
		.map((model) => ({
			id: model.id,
			name: model.name || model.id,
			free:
				model.id.endsWith(":free") ||
				(Number(model.pricing?.prompt) === 0 &&
					Number(model.pricing?.completion) === 0),
		}))
		.sort((a, b) => Number(b.free) - Number(a.free));
	localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), models }));
	return models;
}

/**
 * The models a provider or server really has, for this key.
 * @param {import("./providers").AiProvider} provider
 * @param {string} baseUrl
 * @param {string} key
 * @returns {Promise<string[]>}
 */
export async function serverModels(provider, baseUrl, key) {
	const headers = {};
	if (key) headers.authorization = `Bearer ${key}`;
	if (key && provider.format === "anthropic") {
		delete headers.authorization;
		headers["x-api-key"] = key;
		headers["anthropic-version"] = "2023-06-01";
		headers["anthropic-dangerous-direct-browser-access"] = "true";
	}
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), LIST_WAIT);
	try {
		const response = await providerFetch(provider, `${baseUrl}/models`, {
			headers,
			signal: controller.signal,
		});
		if (!response.ok) throw new Error(`${response.status}`);
		const data = await response.json();
		const list = Array.isArray(data) ? data : data?.data || data?.models || [];
		const ids = list.map((model) => model?.id || model?.name).filter(Boolean);
		return [...new Set(ids.filter((id) => !OTHER.test(id)))].sort();
	} finally {
		clearTimeout(timer);
	}
}

function readCache() {
	try {
		const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
		if (cache && Date.now() - cache.at < CACHE_MS && cache.models?.length) {
			return cache.models;
		}
	} catch {
		// ignore a broken cache
	}
	return null;
}
