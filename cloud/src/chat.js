/**
 * Kite Cloud's chat: an OpenAI-compatible request checked against
 * maintenance, the user's plan, daily limits and per-model limits, then
 * sent on to a provider from the pool. Only counts are written to the
 * ledger, never prompts or code.
 */

import inflight from "./inflight.js";
import readJson from "./packed.js";
import { count, planOf } from "./settings.js";

/** Room for a long conversation and three pictures. */
const MAX_BODY = 3 * 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const CANCELLED = 499;
/**
 * What a provider gets to see of a request. Others can cost more than the
 * plan allows: many answers at once, a longer one, or a paid search.
 */
const FIELDS = ["messages", "tools", "tool_choice", "temperature", "top_p", "stop", "response_format"];

/**
 * @param {{store: any, pool: any, settings: any, accounts: any, now: () => number}} deps
 */
export default function chatOf({ store, pool, settings, accounts, now }) {
	const jobs = inflight({ now });
	const stops = stopCounter();
	return { chat, stop, todayUsage };

	/** Today's use against the user's plan, or their own limits when set. */
	async function todayUsage(user, current) {
		const start = dayStart(now());
		const [used, earlier] = await Promise.all([
			store.usageSince(user.id, start),
			accounts.carried(user),
		]);
		const own = user.limits || {};
		const plan = planOf(user, current);
		return {
			requests: used.requests + earlier.requests,
			tokens: used.tokens + earlier.tokens,
			limitRequests: own.dailyRequests ?? plan.dailyRequests,
			limitTokens: own.dailyTokens ?? plan.dailyTokens,
			resetAt: new Date(start + DAY).toISOString(),
		};
	}

	/** One chat request; sent twice with the same key it runs and counts once. */
	function chat(request, user) {
		const key = request.headers.get("idempotency-key");
		return jobs.once(user.id, key, (signal) => answer(request, user, signal));
	}

	/** Stop in the app: ends the running request at the provider too. */
	function stop(user, key) {
		return json({ stopped: jobs.cancel(user.id, key) });
	}

	async function answer(request, user, signal) {
		const length = Number(request.headers.get("content-length") || 0);
		if (length > MAX_BODY) return refuse(413, "", "The request is too large for Kite Cloud.");
		const current = await settings.get();
		if (current.maintenance) return refuse(503, "kite_maintenance", current.maintenance);
		const models = await pool.models();
		if (!models.length) {
			return refuse(503, "kite_setup", "Kite Cloud is being set up and cannot answer yet.");
		}
		const body = await readJson(request);
		if (!Array.isArray(body.messages) || !body.messages.length) {
			return refuse(400, "kite_request", "The request has no messages.");
		}
		const plan = planOf(user, current);
		const mine = plan.models.length
			? models.filter((item) => plan.models.includes(item.id))
			: models;
		const modelId = String(body.model || (mine[0] || models[0]).id);
		if (!models.some((item) => item.id === modelId)) {
			// Never swap the model silently: the user sees what they asked for.
			const names = mine.map((item) => item.id).join(", ");
			return refuse(400, "kite_model", `Kite Cloud has no model "${modelId}". Pick one of: ${names}.`);
		}
		if (!mine.some((item) => item.id === modelId)) {
			return refuse(
				403,
				"kite_plan",
				`Your plan (${plan.name}) does not include ${modelId}. Models on your plan: ${mine.map((item) => item.id).join(", ") || "none right now"}.${upgradeHint(current)}`,
			);
		}
		const most = estimate([body.messages, body.tools]) + answerSize(body, plan);
		const ticket = jobs.begin(user.id, modelId, most);
		try {
			const { refusal, usage } = await checkLimits(user, current, ticket);
			if (refusal) return refusal;
			return await complete({ body, plan, modelId, user, usage, signal });
		} finally {
			jobs.end(ticket);
		}
	}

	/** The daily limits, counting the user's requests that still run. */
	async function checkLimits(user, current, ticket) {
		const limit = current.modelLimits[ticket.model];
		let running;
		let usage;
		let ofModel;
		do {
			running = jobs.before(ticket);
			[usage, ofModel] = await Promise.all([
				todayUsage(user, current),
				limit ? store.usageSince(user.id, dayStart(now()), ticket.model) : null,
			]);
			// One of them reached the ledger meanwhile: count again.
		} while (running.some((other) => other.done));
		const runningTokens = running.reduce((sum, other) => sum + other.tokens, 0);
		if (
			usage.requests + running.length >= usage.limitRequests ||
			usage.tokens + runningTokens >= usage.limitTokens
		) {
			return {
				refusal: refuse(
					429,
					"kite_quota",
					`Today's Kite Cloud limit is used up (${usage.requests}/${usage.limitRequests} requests, ${usage.tokens}/${usage.limitTokens} tokens). It resets at ${usage.resetAt}. You can add your own API key to keep going.${upgradeHint(current)}`,
					{ resetAt: usage.resetAt },
				),
			};
		}
		// Stopped requests are free, but the providers worked on them.
		if (stops.today(user.id) + running.length >= usage.limitRequests) {
			return {
				refusal: refuse(
					429,
					"kite_quota",
					`Too many requests were stopped today. Kite Cloud works again for you at ${usage.resetAt}. You can add your own API key to keep going.`,
					{ resetAt: usage.resetAt },
				),
			};
		}
		const sameModel = running.filter((other) => other.model === ticket.model).length;
		if (limit && ofModel.requests + sameModel >= limit) {
			return {
				refusal: refuse(
					429,
					"kite_quota",
					`Today's limit for ${ticket.model} is used up (${ofModel.requests}/${limit} requests). Pick another model or try again after ${usage.resetAt}.${upgradeHint(current)}`,
					{ resetAt: usage.resetAt },
				),
			};
		}
		return { usage };
	}

	async function complete({ body, plan, modelId, user, usage, signal }) {
		const forwarded = { ...allowed(body), stream: false, max_tokens: answerSize(body, plan) };
		const result = await pool.complete(forwarded, modelId, dayStart(now()), signal);
		if (signal.aborted) {
			stops.add(user.id);
			await record(user, modelId, 0, 0, CANCELLED, result.providerId);
			return refuse(CANCELLED, "kite_cancelled", "Stopped.");
		}
		if (result.error) {
			await record(user, modelId, 0, 0, result.error.status, result.providerId);
			const { status, message, retryAfter } = result.error;
			return refuse(status, "kite_provider", message, retryAfter ? { retryAfter } : {});
		}
		const { data } = result;
		// A provider that reports no usage is counted by length (about 4
		// characters a token), so its answers are not free of the limit.
		const told = [count(data.usage?.prompt_tokens), count(data.usage?.completion_tokens)];
		const [input, output] = told.some(Boolean) ? told : [estimate(body.messages), estimate(data.choices)];
		await record(user, modelId, input, output, 200, result.providerId);
		return json(data, 200, {
			"X-Kite-Usage": `${usage.requests + 1}/${usage.limitRequests}`,
			"X-Kite-Tokens": `${usage.tokens + input + output}/${usage.limitTokens}`,
		});
	}

	/** Requests stopped today per user, in this server's memory. */
	function stopCounter() {
		const counts = new Map();
		let day = 0;
		return { today, add };

		function today(userId) {
			if (day !== dayStart(now())) counts.clear();
			day = dayStart(now());
			return counts.get(userId) || 0;
		}

		function add(userId) {
			counts.set(userId, today(userId) + 1);
		}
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

/** The longest answer asked for, never longer than the plan's. */
function answerSize(body, plan) {
	const wanted = count(body.max_tokens) || count(body.max_completion_tokens);
	return Math.min(wanted || plan.maxOutputTokens, plan.maxOutputTokens);
}

/** Nothing is sold in the app: the owner changes plans by hand. */
function upgradeHint({ upgradeEmail }) {
	return upgradeEmail ? ` For a bigger plan, write to ${upgradeEmail}.` : "";
}

/** Midnight UTC of the day `time` falls in: daily limits reset then. */
export function dayStart(time) {
	const date = new Date(time);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function allowed(body) {
	const known = Object.fromEntries(
		FIELDS.filter((name) => body[name] !== undefined).map((name) => [name, body[name]]),
	);
	if (!known.tools) return known;
	const tools = [known.tools].flat().filter((tool) => tool?.type === "function");
	if (tools.length) return { ...known, tools };
	const { tools: none, tool_choice, ...rest } = known;
	return rest;
}

/** A picture counts about 1600 tokens; its data is not read as text. */
function estimate(value) {
	const text = JSON.stringify(value ?? "");
	return Math.ceil(text.replace(/data:image\/[^"]+/g, "x".repeat(6400)).length / 4);
}

function refuse(status, code, message, extra = {}) {
	return json({ error: { ...(code ? { code } : {}), message, ...extra } }, status);
}

function json(data, status = 200, headers = {}) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}
