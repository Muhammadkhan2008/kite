import { bad, body, json } from "./admin.js";
import { AUTO } from "./gateway.js";
import { count } from "./settings.js";

const LIMITS = ["rpmLimit", "rpdLimit", "tpdLimit"];
const SIZES = ["Small", "Medium", "Large", "Frontier"];
const STRATEGIES = ["priority", "balanced", "smartest", "fastest", "reliable"];
const NO_GATEWAY = "ApiDoct is not set up on this server (APIDOCT_URL, APIDOCT_KEY).";

/**
 * ApiDoct on the console: its keys, limits, models and health. Only these
 * calls reach its management API, and a key goes in but never comes back.
 * @param {{gateway: any, pool: any, settings: any, now: () => number}} deps
 */
export default function adminGateway({ gateway, pool, settings, now }) {
	const routes = [
		["GET", "", "view", overview],
		["PUT", "/shown", "providers", saveShown],
		["PUT", "/routing", "providers", saveRouting],
		["POST", "/test", "providers", test],
		["POST", "/check", "providers", checkAll],
		["POST", "/keys", "providers", addKey],
		["PATCH", "/keys/(\\d+)", "providers", changeKey],
		["DELETE", "/keys/(\\d+)", "providers", removeKey],
		["POST", "/keys/(\\d+)/test", "providers", testKey],
		["GET", "/keys/(\\d+)/models", "providers", findModels],
		["POST", "/keys/(\\d+)/models", "providers", addModel],
		["PATCH", "/models/(\\d+)", "providers", changeModel],
	];
	return routes.map(([method, path, need, run]) => ({
		method,
		path: new RegExp(`^/v1/admin/gateway${path}$`),
		need,
		run: (context) => (gateway ? answer(run, context) : bad(NO_GATEWAY, 404)),
	}));

	/** What ApiDoct refuses is the founder's to read, not a server error. */
	async function answer(run, context) {
		try {
			return await run(context);
		} catch (error) {
			if (!error.status) throw error;
			return bad(error.message, error.status);
		}
	}

	async function overview() {
		// The first call may wake it; the others then find it running.
		const keys = await gateway.manage("GET", "keys");
		const [models, usable, routing, { providers }, summary, { gatewayModels }] = await Promise.all([
			gateway.manage("GET", "models"),
			gateway.models(),
			gateway.manage("GET", "fallback/routing"),
			gateway.manage("GET", "keys/providers"),
			gateway.manage("GET", "analytics/summary?range=24h"),
			settings.get(),
		]);
		return json({
			keys: keys.map(keyOf),
			models: models.map(modelOf),
			usable,
			shown: gatewayModels,
			strategy: routing.strategy,
			strategies: STRATEGIES,
			platforms: providers.map(({ platform, name, keyless }) => ({ platform, name, keyless })),
			day: {
				requests: summary.totalRequests || 0,
				successRate: Math.round(summary.successRate || 0),
				tokens: (summary.totalInputTokens || 0) + (summary.totalOutputTokens || 0),
			},
			health: pool.health(await gateway.provider()),
		});
	}

	/** Which models Kite's users may pick, in this order. */
	async function saveShown({ request, audit }) {
		const { gatewayModels: before } = await settings.get();
		const { models } = await body(request);
		const { gatewayModels } = await settings.save({ gatewayModels: models });
		await audit("gateway.shown", "", { before: before.join(", ") || AUTO, after: gatewayModels.join(", ") || AUTO });
		return json({ shown: gatewayModels });
	}

	async function saveRouting({ request, audit }) {
		const { strategy } = await body(request);
		if (!STRATEGIES.includes(strategy)) return bad("Unknown way to choose.");
		await gateway.manage("PUT", "fallback/routing", { strategy });
		await audit("gateway.routing", "", { strategy });
		return json({ strategy });
	}

	/** One tiny question, the way a user's request goes. */
	async function test({ request }) {
		const { model } = await body(request);
		const started = now();
		const result = await pool.ask(await gateway.provider(), {
			model: String(model || AUTO),
			messages: [{ role: "user", content: "Reply with the single word OK." }],
			max_tokens: 200,
		});
		const ms = now() - started;
		if (!result.data) {
			return json({ ok: false, ms, message: result.refused || result.error?.message || result.reason });
		}
		const by = result.data._routed_via;
		const reply = String(result.data.choices[0]?.message?.content || "").trim().slice(0, 40);
		return json({ ok: true, ms, reply, by: by ? `${by.platform} · ${by.model}` : "" });
	}

	async function checkAll() {
		await gateway.manage("POST", "health/check-all");
		return json({ ok: true });
	}

	/** Does the provider know this key, and does it answer a question? */
	async function testKey({ match }) {
		const { status } = await gateway.manage("POST", `health/check/${match[1]}`);
		return json({ status, ...(await question({ keyId: Number(match[1]) })) });
	}

	async function question(target) {
		const asked = await gateway.manage("POST", "models/test", target);
		const reply = String(asked.content || "").trim().slice(0, 40);
		return {
			ok: Boolean(asked.success),
			note: asked.success
				? `Works: ${asked.modelId} replied "${reply}" (${asked.latencyMs} ms).`
				: `Not working: ${String(asked.error || "no answer").slice(0, 300)}`,
		};
	}

	/** What the provider of this key offers today. */
	async function findModels({ match }) {
		const { models } = await gateway.manage("GET", `keys/${match[1]}/models`);
		return json({
			models: models.map(({ id, name, contextWindow, supportsTools, supportsVision, isFree, enabled }) => ({
				id, name, enabled, isFree, context: contextWindow || 0, tools: supportsTools, pictures: supportsVision,
			})),
		});
	}

	/** A model comes in only after it answered with this key. */
	async function addModel({ request, match, audit }) {
		const { model } = await body(request);
		const id = String(model?.id || "").trim();
		if (!id) return bad("Which model?");
		const keyId = Number(match[1]);
		const tested = await question({ keyId, modelId: id });
		if (!tested.ok) return json({ ...tested, note: `Not added. ${tested.note}` });
		const abilities = { supportsTools: model.tools !== false, supportsVision: model.pictures === true };
		const key = (await gateway.manage("GET", "keys")).find((one) => one.id === keyId);
		if (key?.platform === "custom") {
			await gateway.manage("POST", "keys/custom", { keyId, models: [{ model: id, ...abilities }] });
		} else {
			const contextWindow = Number(model.context) || null;
			await gateway.manage("POST", `keys/${keyId}/models`, { models: [{ id, name: String(model.name || id), contextWindow, ...abilities }] });
		}
		await audit("gateway.model.add", id, { key: keyId, platform: key?.platform });
		return json({ ...tested, note: `Added. ${tested.note}` });
	}

	async function addKey({ request, audit }) {
		const input = await body(request);
		const platform = String(input.platform || "").trim();
		const label = String(input.label || "").trim().slice(0, 60);
		const key = String(input.key || "").trim();
		const baseUrl = String(input.baseUrl || "").trim();
		const models = String(input.models || "").split(/[\s,]+/).filter(Boolean).slice(0, 100);
		if (platform === "custom" && !/^https:\/\//.test(baseUrl)) return bad("The endpoint must start with https://");
		if (platform === "custom" && !models.length) return bad("Type at least one model of this endpoint.");
		const added =
			platform === "custom"
				? await gateway.manage("POST", "keys/custom", { baseUrl, models, label, ...(key ? { apiKey: key } : {}) })
				: await gateway.manage("POST", "keys", { platform, label, ...(key ? { key } : {}) });
		const id = added.id ?? added.keyId;
		await audit("gateway.key.add", String(id ?? ""), { platform, label });
		return json({ id, note: added.notice || "" });
	}

	async function changeKey({ request, match, audit }) {
		const input = await body(request);
		const change = limitsOf(input);
		if (typeof input.enabled === "boolean") change.enabled = input.enabled;
		if (typeof input.label === "string") change.label = input.label.trim().slice(0, 60);
		if (!Object.keys(change).length) return bad("Nothing to change.");
		await gateway.manage("PATCH", `keys/${match[1]}`, change);
		await audit("gateway.key.change", match[1], change);
		return json({ ok: true });
	}

	async function removeKey({ match, audit }) {
		await gateway.manage("DELETE", `keys/${match[1]}`);
		await audit("gateway.key.delete", match[1]);
		return json({ ok: true });
	}

	async function changeModel({ request, match, audit }) {
		const input = await body(request);
		// Here 0 is not a limit ApiDoct knows: no limit is null.
		const change = Object.fromEntries(
			Object.entries(limitsOf(input)).map(([name, limit]) => [name, limit || null]),
		);
		// The second one is ApiDoct's own list for "auto".
		if (typeof input.enabled === "boolean") Object.assign(change, { enabled: input.enabled, fallbackEnabled: input.enabled });
		if (SIZES.includes(input.size)) change.sizeLabel = input.size;
		if (!Object.keys(change).length) return bad("Nothing to change.");
		await gateway.manage("PATCH", `models/${match[1]}`, change);
		await audit("gateway.model.change", match[1], change);
		return json({ ok: true });
	}
}

/** The limits in a request; an emptied box means the provider's own. */
function limitsOf(input) {
	const given = LIMITS.filter((name) => name in input);
	return Object.fromEntries(
		given.map((name) => [name, input[name] === "" || input[name] === null ? null : count(input[name])]),
	);
}

function keyOf(key) {
	return {
		id: key.id,
		platform: key.platform,
		label: key.label,
		hint: String(key.maskedKey || "").slice(-4),
		baseUrl: key.baseUrl || "",
		status: key.status,
		problem: key.lastHealthError || "",
		enabled: key.enabled,
		limits: key.limits || {},
		usage: key.usage || {},
		resting: (key.cooldowns || []).length,
	};
}

function modelOf(model) {
	return {
		id: model.id,
		platform: model.platform,
		name: model.modelId,
		title: model.displayName,
		enabled: model.enabled && model.fallbackEnabled !== false,
		offReason: model.offReason || "",
		size: model.sizeLabel,
		context: model.contextWindow || 0,
		tools: model.supportsTools,
		pictures: model.supportsVision,
		limits: { rpm: model.rpmLimit, rpd: model.rpdLimit, tpd: model.tpdLimit },
	};
}
