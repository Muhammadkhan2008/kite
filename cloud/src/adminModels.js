import { bad, body, json } from "./admin.js";
import { originOf } from "./adminProviders.js";

const ANSWER_MS = 20 * 1000;
const MAX_MODELS = 1000;

/**
 * Asks a provider which models it has, so the team can pick them instead of
 * typing their names. Also works before the provider is saved.
 * @param {{store: any, box: any, fetch: typeof fetch}} deps
 */
export default function adminModels({ store, box, fetch: send }) {
	return [
		{ method: "POST", path: /^\/v1\/admin\/provider-models$/, need: "providers", run: list },
	];

	async function list({ request }) {
		const input = await body(request);
		const baseUrl = String(input.baseUrl || "").trim().replace(/\/+$/, "");
		if (!originOf(baseUrl)) return bad("The endpoint must start with https://");
		const key = String(input.key || "").trim() || (await savedKey(input.id, baseUrl));
		if (!key) return bad("Paste the API key first.");
		let response;
		let answer;
		try {
			response = await send(`${baseUrl}/models`, {
				headers: { Authorization: `Bearer ${key}` },
				signal: AbortSignal.timeout(ANSWER_MS),
			});
			answer = await response.json().catch(() => null);
		} catch {
			return bad("The provider did not answer. Check the endpoint.");
		}
		if (response.status === 401 || response.status === 403) {
			return bad("The provider refused this key.");
		}
		const models = [answer?.data, answer?.models, answer].find(Array.isArray) || [];
		const ids = models.map((model) => String(model?.id || model?.name || "")).filter(Boolean);
		if (!response.ok || !ids.length) {
			return bad(`The provider gave no list of models (${response.status}). Type their names.`);
		}
		return json({ models: [...new Set(ids)].sort().slice(0, MAX_MODELS) });
	}

	/** Only for the server it was saved for. */
	async function savedKey(id, baseUrl) {
		const provider = (await store.listProviders()).find((item) => item.id === id);
		if (!provider || originOf(provider.baseUrl) !== originOf(baseUrl)) return "";
		return box.open(provider.keyEnc);
	}
}
