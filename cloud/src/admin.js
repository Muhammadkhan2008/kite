/**
 * The owner's API behind /admin: add, change, test and remove model
 * providers. Only Clerk users listed in ADMIN_USER_IDS get in. Keys are
 * sealed before they are stored and never sent back (only the last 4).
 */

const MAX_MODELS = 50;
const MAX_PROVIDERS = 100;

/**
 * @param {{store: any, pool: any, box: any, clerk: any, env: Record<string, string>, now: () => number, dayStart: (time: number) => number}} deps
 * @returns {(request: Request, pathname: string) => Promise<Response>}
 */
export default function adminRoutes({ store, pool, box, clerk, env, now, dayStart }) {
	const admins = String(env.ADMIN_USER_IDS || "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);

	return async function handle(request, pathname) {
		if (!clerk) return json({ error: { message: "Admin needs Clerk sign-in." } }, 404);
		let userId;
		try {
			const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
			({ userId } = await clerk.verify(token));
		} catch (error) {
			return json({ error: { message: error.message } }, 401);
		}
		if (!admins.includes(userId)) {
			return json(
				{
					error: {
						code: "kite_not_admin",
						message: `This account is not a Kite Cloud admin. Its id is ${userId}: add it to ADMIN_USER_IDS on the server.`,
						userId,
					},
				},
				403,
			);
		}
		const method = request.method;
		const match = /^\/v1\/admin\/providers(?:\/([\w-]+))?(\/test)?$/.exec(pathname);
		if (method === "GET" && pathname === "/v1/admin/providers") return list();
		if (method === "POST" && pathname === "/v1/admin/providers") return save(request);
		if (method === "DELETE" && match?.[1] && !match[2]) return remove(match[1]);
		if (method === "POST" && match?.[1] && match[2]) return test(match[1], request);
		return json({ error: { message: "Not found" } }, 404);
	};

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

	async function save(request) {
		const input = await request.json().catch(() => ({}));
		const providers = await store.listProviders();
		const old = providers.find((provider) => provider.id === input.id);
		if (!old && providers.length >= MAX_PROVIDERS) return bad("Too many providers.");
		const name = String(input.name || "").trim().slice(0, 60);
		const baseUrl = String(input.baseUrl || "").trim().replace(/\/+$/, "");
		const models = parseModels(input.models);
		if (!name) return bad("Give the provider a name.");
		if (!/^https:\/\/[^\s/]+/.test(baseUrl)) return bad("The endpoint must start with https://");
		if (!models.length) return bad("Add at least one model.");
		if (models.length > MAX_MODELS) return bad(`At most ${MAX_MODELS} models per provider.`);
		const key = String(input.key || "").trim();
		if (!old && !key) return bad("Paste the API key.");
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
		return json({ provider: withoutKey(provider) });
	}

	async function remove(id) {
		await store.removeProvider(id);
		pool.forget(id);
		return json({ ok: true });
	}

	/** Sends a tiny request to one provider, so a wrong key or model shows at once. */
	async function test(id, request) {
		const provider = (await store.listProviders()).find((item) => item.id === id);
		if (!provider) return json({ error: { message: "Provider not found." } }, 404);
		const { model } = await request.json().catch(() => ({}));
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

function withoutKey({ keyEnc, key, ...rest }) {
	return rest;
}

function count(value) {
	const number = Math.floor(Number(value) || 0);
	return Math.max(0, Math.min(number, 1e12));
}

function randomId() {
	return [...crypto.getRandomValues(new Uint8Array(6))]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

function bad(message) {
	return json({ error: { message } }, 400);
}

function json(data, status = 200) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}
