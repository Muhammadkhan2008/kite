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
