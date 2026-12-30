import cloudRequest, { isFinal } from "ai/cloudRequest";
import { isWaking, WAKE_LIMIT, WAKE_WAIT, WAKING } from "ai/cloudWake";
import aiConfig from "ai/config";
import { isTooLong } from "ai/contextLimit";
import { hiddenFailure, readFailure, refusesApp } from "ai/failure";
import { buildRequest, readBody, readReply } from "ai/formats";
import { hasPictures } from "ai/formats/pictures";
import { readCalls } from "ai/formats/textTools";
import { tidyCalls } from "ai/formats/toolCalls";
import readLive from "ai/liveReply";
import providerFetch, { MOVED, READ_TIMEOUT } from "ai/providerFetch";
import learner from "ai/quirks";
import rateLimitWait, {
	cloudWait,
	MINUTE_WAIT,
	QUIET_WAIT,
} from "ai/rateLimit";

const MAX_ATTEMPTS = 4;
/** What a thinking model gets when its first try was all thoughts. */
const THINKING_TOKENS = 32_000;
/** Provider and gateway errors that usually pass on a second try. */
const RETRY_STATUS = new Set([408, 500, 502, 503, 504, 520, 522, 524, 529]);
/** A try that failed this late is not repeated: the user has waited enough. */
const LONG_TRY = 60_000;

/**
 * Provider-neutral conversation used by the agent:
 * - {role: "user", content, images?: string[]} pictures as data URLs
 * - {role: "assistant", content, toolCalls: [{id, name, args}]}
 * - {role: "tool", results: [{id, name, content, isError}]}
 * @typedef {object} AgentMessage
 */

/**
 * One model turn with tools. Streamed, so the user sees what arrives and no
 * gateway gives up on a long silence; the calls are used once all is there.
 * @param {object} options
 * @param {string} options.system
 * @param {AgentMessage[]} options.messages
 * @param {Array<{name: string, description: string, parameters: object}>} options.tools
 * @param {AbortSignal} [options.signal]
 * @param {(attempt: number, reason: string) => void} [options.onRetry]
 * @param {(draft: {text: string, thought?: string, toolCalls: object[]}) => void} [options.onDraft] the answer so far
 * @param {(usage: import("ai/formats/usage").Usage) => void} [options.onUsage] what an answer cost, also one that was asked for again
 * @returns {Promise<{text: string, thought?: string, toolCalls: Array<{id: string, name: string, args: object}>, truncated?: boolean}>}
 */
export default async function complete({
	system,
	messages,
	tools,
	signal,
	onRetry,
	onDraft,
	onUsage,
}) {
	const provider = aiConfig.activeProvider();
	if (!aiConfig.isReady()) {
		throw new Error(
			`Add your ${provider.name} API key in Settings › AI Assistant first.`,
		);
	}
	const extra = cloudRequest(provider, signal);
	try {
		return await attempts({
			system,
			messages,
			tools,
			signal,
			onRetry,
			onDraft,
			onUsage,
			provider,
			extra,
		});
	} finally {
		extra.end();
	}
}

async function attempts({
	system,
	messages,
	tools,
	signal,
	onRetry,
	onDraft,
	onUsage,
	provider,
	extra,
}) {
	const model = aiConfig.activeModel();
	const baseUrl = aiConfig.activeBaseUrl();
	const { temperature } = aiConfig.value;
	const server = learner(provider, baseUrl, model, hasPictures(messages));
	let { maxTokens } = aiConfig.value;
	let fixedTokens = false;
	const wakeUntil = Date.now() + WAKE_LIMIT;
	let waking = false;
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		const { quirks } = server;
		const request = buildRequest({
			provider,
			quirks,
			system,
			messages,
			tools,
			settings: { temperature, maxTokens },
			model,
			baseUrl,
			key: aiConfig.getKey(provider.id),
			stream: !provider.cloud,
		});
		let response;
		let text;
		const sent = Date.now();
		let heard = sent;
		try {
			response = await providerFetch(provider, request.url, {
				method: "POST",
				headers: { ...request.headers, ...extra.headers },
				body: JSON.stringify(request.body),
				signal,
			});
			// The body can drop after the headers arrived: that is a lost
			// connection too, so it is read inside the same retry.
			text = await readLive(response, request.format, (draft) => {
				heard = Date.now();
				// Its tool calls are text too: nothing to read for the user.
				onDraft?.(quirks.textTools ? { ...draft, text: "" } : draft);
			});
		} catch (error) {
			if (signal?.aborted || error?.name === "AbortError") throw error;
			if (error.code === MOVED) throw error;
			// It took the request and then said nothing: three more waits like
			// this one would only look like a hang.
			if (Date.now() - heard >= READ_TIMEOUT) throw silent(provider, model);
			// Phone networks drop often: wait and try again before giving up.
			if (attempt < MAX_ATTEMPTS) {
				onRetry?.(attempt, "connection lost");
				await sleep(backoff(attempt), signal);
				continue;
			}
			throw unreachable(error, provider, request.url);
		}
		const data = readBody(text, request.format);
		const hidden =
			response.ok && !provider.cloud ? hiddenFailure(text, data) : null;
		if (response.ok && !hidden) {
			if (!data && attempt < MAX_ATTEMPTS) {
				onRetry?.(attempt, "incomplete response");
				await sleep(backoff(attempt), signal);
				continue;
			}
			if (!data) throw new Error("The model returned an invalid response");
			extra.answered(response);
			const reply = readReply(data, request.format, { tools, quirks });
			if (reply.usage) onUsage?.(reply.usage);
			// Thinking used every token before a word was said.
			const roomier = Math.min(maxTokens * 4, THINKING_TOKENS);
			if (isEmpty(reply) && reply.truncated && maxTokens < roomier) {
				maxTokens = roomier;
				continue;
			}
			const lost = request.body.stream && lostInStream(reply, tools);
			if (lost && server.use({ whole: true })) {
				attempt--;
				continue;
			}
			server.keep();
			return { ...reply, source: `${provider.id}|${model}` };
		}
		const failure = hidden || readFailure(response.status, text, data);
		const { status, message } = failure;
		const code = provider.cloud ? data?.error?.code : "";
		if (isFinal(code)) {
			throw requestError(status, message, provider, code);
		}
		if (server.adapt(failure)) {
			// Asked in another way, so it is not one of the same tries.
			attempt--;
			continue;
		}
		const affordable = affordableTokens(status, message);
		if (!fixedTokens && affordable) {
			fixedTokens = true;
			maxTokens = affordable;
			continue;
		}
		const wait = provider.cloud
			? cloudWait(data?.error)
			: rateLimitWait(status, response.headers, message, {
					attempt,
					longest: MINUTE_WAIT,
				});
		if (wait && attempt < MAX_ATTEMPTS) {
			const until = wait > QUIET_WAIT ? `, free again in ${wait} s` : "";
			const reason = provider.cloud ? "Kite Cloud is busy" : "rate limit";
			onRetry?.(attempt, `${reason}${until}`);
			await sleep(wait * 1000, signal);
			continue;
		}
		if (provider.cloud && isWaking(status, data) && Date.now() < wakeUntil) {
			// Asked with the same request key, so it still counts once.
			if (!waking) onRetry?.(attempt, WAKING);
			waking = true;
			await sleep(WAKE_WAIT, signal);
			attempt--;
			continue;
		}
		if (failure.attempt) {
			// The provider refused the model's own broken call: read it here.
			const found = readCalls(failure.attempt, tools, true);
			if (found.calls.length) {
				return { text: found.text, toolCalls: tidyCalls(found.calls, tools) };
			}
		}
		const again = RETRY_STATUS.has(status) || failure.attempt;
		const late = Date.now() - sent > LONG_TRY;
		if (again && !late && attempt < MAX_ATTEMPTS) {
			onRetry?.(attempt, `${status} from the provider`);
			await sleep(backoff(attempt), signal);
			continue;
		}
		// No address worked: the answer of the one the user typed says most.
		const { lost } = server;
		const final = lost && [404, 405, 501].includes(status) ? lost : failure;
		throw requestError(final.status, final.message, provider, code);
	}
	throw new Error("The model did not answer");
}

/** Some relays drop tool calls, or what is in them, when they stream. */
function lostInStream(reply, tools) {
	if (isEmpty(reply)) return !reply.truncated;
	return reply.toolCalls.some(({ name, args }) => {
		const tool = tools.find((it) => it.name === name);
		const isNeeded = tool?.parameters?.required?.length > 0;
		return isNeeded && !Object.keys(args).length;
	});
}

function isEmpty({ text, toolCalls }) {
	return !text.trim() && !toolCalls.length;
}

/** @returns {Error} the provider took the request and never answered it */
export function silent(provider, model) {
	return new Error(
		`${provider.name} took the request but did not answer. "${model}" may be busy or unavailable there. Try again later, or pick another model.`,
	);
}

/** @returns {Error} says which address did not answer */
export function unreachable(error, provider, url) {
	if (provider.cloud || error?.code === MOVED) return error;
	return new Error(
		`Kite could not reach ${provider.name} at ${url.split("/")[2]} (${error?.message || error}). Check the internet connection, and the Endpoint URL in Settings › AI Agent.`,
		{ cause: error },
	);
}

/** The failure in the user's words, with Kite Cloud's code for the buttons. */
export function requestError(status, message, provider, code) {
	return Object.assign(new Error(friendlyError(status, message, provider)), {
		status,
		code,
	});
}

/**
 * OpenRouter answers 402 with "can only afford N" when the credit left is
 * below max_tokens; a smaller request still works.
 */
export function affordableTokens(status, message) {
	if (status !== 402) return 0;
	const match = /can only afford (\d+)/i.exec(message);
	const tokens = match ? Math.floor(Number(match[1]) * 0.9) : 0;
	return tokens >= 256 ? tokens : 0;
}

/** 1.5 s, 4 s, 8 s: long enough for a gateway to recover. */
export function backoff(attempt) {
	return [1500, 4000, 8000][attempt - 1] || 8000;
}

/** Waits, and ends at once with an AbortError when the user stops. */
export function sleep(ms, signal) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(done, ms);
		signal?.addEventListener("abort", stop);
		if (signal?.aborted) stop();

		function done() {
			signal?.removeEventListener("abort", stop);
			resolve();
		}

		function stop() {
			clearTimeout(timer);
			signal.removeEventListener("abort", stop);
			reject(new DOMException("Aborted", "AbortError"));
		}
	});
}

/** Turns provider errors into a next step the user can take. */
export function friendlyError(status, answer, provider) {
	// A gateway's error page is HTML: its code says more than its markup.
	const message = /^\s*</.test(answer) ? "" : answer;
	const name = provider?.needsUrl ? aiConfig.providerName() : provider?.name;
	if (isTooLong(message)) {
		return `This conversation is too long for the model "${aiConfig.activeModel()}". Start a new chat, or pick a model with a bigger context in Settings › AI Agent › Model. (${message})`;
	}
	if (provider?.cloud) {
		if (status === 401) {
			return "Your Kite Cloud sign-in expired. Sign in again in Settings › AI Agent › Kite Cloud.";
		}
		// The server's own words: maintenance, plan, model, blocked, or the
		// daily limit with its reset time (shown in the phone's time zone).
		if (!message) return `Kite Cloud is not available right now (${status}).`;
		return message.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (iso) =>
			new Date(iso).toLocaleTimeString([], {
				hour: "2-digit",
				minute: "2-digit",
				hour12: false,
			}),
		);
	}
	if (
		/support tool use|does not support tools|tool use is not supported|tools? (are|is) not supported/i.test(
			message,
		)
	) {
		return `The model "${aiConfig.activeModel()}" cannot use tools, so the agent cannot edit files or run commands with it. Pick another model in Settings › AI Agent › Model (models marked "tools"), or use Ask mode.`;
	}
	if (refusesApp(message)) {
		return `${name} only lets certain apps in, such as Claude Code or Codex, and refused Kite's agent. Open Claude Code or Codex CLI in Kite's extensions and use this provider there, or pick another provider in Settings › AI Agent. (${message})`;
	}
	if (status === 402) {
		return `${name} has no credit left for this request. Add credit on ${name}, pick a free model, or lower "Max tokens" in Settings › AI Agent.${message && ` (${message})`}`;
	}
	if (status === 401 || status === 403) {
		return `${name} rejected the API key (${status}: ${message}). Check the key in Settings › AI Agent.`;
	}
	if (status === 429) {
		return `${name} rate limit reached. Wait a moment and try again. ${message}`.trim();
	}
	if (status === 504 || status === 524) {
		return silent(provider, aiConfig.activeModel()).message;
	}
	if (status === 503) {
		// Gateways also answer this for a model they do not have.
		return `503: ${message.replace(/\.$/, "") || "The provider is busy"}. If it stays like this, "${aiConfig.activeModel()}" may not be available there: pick another model in Settings › AI Agent › Model.`;
	}
	if (status === 404 && provider?.editableUrl) {
		return `404: ${message || "Not found"}. Check the Endpoint URL and the model name in Settings › AI Agent.`;
	}
	return `${status}: ${message || "Request failed"}`;
}

export { FORMATS as ADAPTERS } from "ai/formats";
