import { bad, body, json } from "./admin.js";
import { count } from "./settings.js";

const MAX_MODELS = 50;
const MAX_PROVIDERS = 100;

/**
 * Providers and their keys: add, change, test and remove. Keys are sealed
 * before they are stored and never sent back (only the last 4).
 * @param {{store: any, pool: any, box: any, now: () => number, dayStart: (time: number) => number}} deps
 */
export default function adminProviders({ store, pool, box, now, dayStart }) {
	const one = /^\/v1\/admin\/providers\/([\w-]+)$/;
	return [
		{ method: "GET", path: /^\/v1\/admin\/providers$/, need: "view", run: list },
		{ method: "POST", path: /^\/v1\/admin\/providers$/, need: "providers", run: save },
		{ method: "DELETE", path: one, need: "providers", run: remove },
		{
			method: "POST",
			path: /^\/v1\/admin\/providers\/([\w-]+)\/test$/,
			need: "providers",
			run: test,
		},
	];

	async function list() {
		const providers = await store.listProviders();
		const today = await store.providerUsageSince(dayStart(now()));
		return json({
			users: await store.countUsers(),
			secretReady: box.ready,
			providers: providers.map((provider) => ({
				...withoutKey(provider),
				today: today[provider.id] || { requests: 0, tokens: 0 },
				health: pool.health(provider.id),
			})),
		});
	}

	async function save({ request, audit }) {
		const input = await body(request);
		const providers = await store.listProviders();
		const old = providers.find((provider) => provider.id === input.id);
		if (!old && providers.length >= MAX_PROVIDERS) return bad("Too many providers.");
		const name = String(input.name || "").trim().slice(0, 60);
		const baseUrl = String(input.baseUrl || "").trim().replace(/\/+$/, "");
		const models = parseModels(input.models);
		if (!name) return bad("Give the provider a name.");
		if (!originOf(baseUrl)) return bad("The endpoint must start with https://");
		if (!models.length) return bad("Add at least one model.");
		if (models.length > MAX_MODELS) return bad(`At most ${MAX_MODELS} models per provider.`);
		const key = String(input.key || "").trim();
		if (!old && !key) return bad("Paste the API key.");
		// Or anyone who may edit providers could have the key sent to a server
		// of their own and read it there.
		if (old && !key && originOf(baseUrl) !== originOf(old.baseUrl)) {
			return bad("The endpoint is on another server. Paste the API key again.");
		}
		if (key && !box.ready) return bad("PROVIDER_KEY_SECRET is not set on the server.");
		const provider = {
			id: old?.id || randomId(),
			name,
			baseUrl,
			keyEnc: key ? await box.seal(key) : old.keyEnc,
			keyHint: key ? key.slice(-4) : old.keyHint,
			models,
			rpm: count(input.rpm),
			concurrency: count(input.concurrency),
			dailyTokens: count(input.dailyTokens),
			priority: count(input.priority ?? 100),
			enabled: input.enabled !== false,
		};
		await store.saveProvider(provider);
		pool.forget(provider.id);
		await audit(old ? "provider.update" : "provider.add", provider.id, {
			name,
			keyChanged: Boolean(key),
			enabled: provider.enabled,
		});
		return json({ provider: withoutKey(provider) });
	}

	async function remove({ match, audit }) {
		const old = (await store.listProviders()).find((item) => item.id === match[1]);
		await store.removeProvider(match[1]);
		pool.forget(match[1]);
		await audit("provider.delete", match[1], { name: old?.name || "" });
		return json({ ok: true });
	}

	/** Sends a tiny request to one provider, so a wrong key or model shows at once. */
	async function test({ request, match }) {
		const provider = (await store.listProviders()).find((item) => item.id === match[1]);
		if (!provider) return bad("Provider not found.", 404);
		const { model } = await body(request);
		const chosen = provider.models.find((item) => item.id === model) || provider.models[0];
		const started = now();
		const result = await pool.ask(provider, {
			model: chosen.upstream,
			messages: [{ role: "user", content: "Reply with the single word OK." }],
			max_tokens: 5,
		});
		const ms = now() - started;
		if (result.data) {
			const reply = String(result.data.choices?.[0]?.message?.content || "").trim().slice(0, 40);
			return json({ ok: true, model: chosen.id, ms, reply });
		}
		return json({
			ok: false,
			model: chosen.id,
			ms,
			message: result.error?.message || `Not working: ${result.reason}.`,
		});
	}
}

/**
 * One model per line or comma: "name" or "name = provider-model-id".
 * @param {string|Array<{id: string, upstream: string}>} value
 */
export function parseModels(value) {
	const items = Array.isArray(value) ? value : String(value || "").split(/[\n,]+/);
	const seen = new Set();
	const models = [];
	for (const item of items) {
		const [id, upstream] =
			typeof item === "string"
				? item.split("=").map((part) => part.trim())
				: [String(item.id || "").trim(), String(item.upstream || "").trim()];
		if (!id || !/^[\w.:/@+-]{1,120}$/.test(id) || seen.has(id)) continue;
		if (upstream && !/^[\w.:/@+-]{1,160}$/.test(upstream)) continue;
		seen.add(id);
		models.push({ id, upstream: upstream || id });
	}
	return models;
}

/** @returns {string} "" for anything but an https address */
export function originOf(address) {
	try {
		const { protocol, origin, username, password } = new URL(address);
		return protocol === "https:" && !username && !password ? origin : "";
	} catch {
		return "";
	}
}

function withoutKey({ keyEnc, key, ...rest }) {
	return rest;
}

function randomId() {
	return [...crypto.getRandomValues(new Uint8Array(6))]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}
