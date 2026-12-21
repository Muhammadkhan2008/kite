/**
 * Kite Cloud's chat: an OpenAI-compatible request checked against
 * maintenance, the user's daily limits and per-model limits, then sent on
 * to a provider from the pool. Only counts are written to the ledger,
 * never prompts or code.
 */

const MAX_BODY = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;

/**
 * @param {{store: any, pool: any, settings: any, now: () => number}} deps
 */
export default function chatOf({ store, pool, settings, now }) {
	return { chat, todayUsage };

	/** Today's use against the plan, or the user's own limits when set. */
	async function todayUsage(user, current) {
		const start = dayStart(now());
		const used = await store.usageSince(user.id, start);
		const own = user.limits || {};
		return {
			requests: used.requests,
			tokens: used.tokens,
			limitRequests: own.dailyRequests ?? current.dailyRequests,
			limitTokens: own.dailyTokens ?? current.dailyTokens,
			resetAt: new Date(start + DAY).toISOString(),
		};
	}

	/** OpenAI-compatible chat, sent on to a provider from the pool. */
	async function chat(request, user) {
		const length = Number(request.headers.get("content-length") || 0);
		if (length > MAX_BODY) {
			return json({ error: { message: "The request is too large for Kite Cloud." } }, 413);
		}
		const current = await settings.get();
		if (current.maintenance) {
			return json({ error: { code: "kite_maintenance", message: current.maintenance } }, 503);
		}
		const models = await pool.models();
		if (!models.length) {
			return json(
				{ error: { message: "Kite Cloud is being set up and cannot answer yet." } },
				503,
			);
		}
		const body = await readJson(request);
		const modelId = body.model || models[0].id;
		if (!models.some((item) => item.id === modelId)) {
			// Never swap the model silently: the user sees what they asked for.
			return json(
				{
					error: {
						code: "kite_model",
						message: `Kite Cloud has no model "${modelId}". Pick one of: ${models.map((item) => item.id).join(", ")}.`,
					},
				},
				400,
			);
		}
		const usage = await todayUsage(user, current);
		if (usage.requests >= usage.limitRequests || usage.tokens >= usage.limitTokens) {
			return json(
				{
					error: {
						code: "kite_quota",
						message: `Today's Kite Cloud limit is used up (${usage.requests}/${usage.limitRequests} requests, ${usage.tokens}/${usage.limitTokens} tokens). It resets at ${usage.resetAt}. You can add your own API key to keep going.`,
						resetAt: usage.resetAt,
					},
				},
				429,
			);
		}
		const modelLimit = current.modelLimits[modelId];
		if (modelLimit) {
			const usedModel = await store.usageSince(user.id, dayStart(now()), modelId);
			if (usedModel.requests >= modelLimit) {
				return json(
					{
						error: {
							code: "kite_quota",
							message: `Today's limit for ${modelId} is used up (${usedModel.requests}/${modelLimit} requests). Pick another model or try again after ${usage.resetAt}.`,
							resetAt: usage.resetAt,
						},
					},
					429,
				);
			}
		}
		const { model: asked, ...rest } = body;
		const cap = current.maxOutputTokens;
		const forwarded = {
			...rest,
			stream: false,
			max_tokens: Math.min(Number(body.max_tokens) || cap, cap),
		};
		const result = await pool.complete(forwarded, modelId, dayStart(now()));
		if (result.error) {
			await record(user, modelId, 0, 0, result.error.status, result.providerId);
			return json({ error: { message: result.error.message } }, result.error.status);
		}
		const data = result.data;
		const input = Number(data.usage?.prompt_tokens || 0);
		const output = Number(data.usage?.completion_tokens || 0);
		await record(user, modelId, input, output, 200, result.providerId);
		return json(data, 200, {
			"X-Kite-Usage": `${usage.requests + 1}/${usage.limitRequests}`,
		});
	}

	function record(user, modelId, input, output, code, providerId = null) {
		return store.addUsage({
			userId: user.id,
			at: now(),
			model: modelId,
			input,
			output,
			status: code,
			providerId,
		});
	}
}

/** Midnight UTC of the day `time` falls in: daily limits reset then. */
export function dayStart(time) {
	const date = new Date(time);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

async function readJson(request) {
	try {
		return (await request.json()) || {};
	} catch {
		return {};
	}
}

function json(data, status = 200, headers = {}) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}
