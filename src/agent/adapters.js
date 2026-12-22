import cloudRequest, { isFinal } from "ai/cloudRequest";
import { isWaking, WAKE_LIMIT, WAKE_WAIT, WAKING } from "ai/cloudWake";
import aiConfig from "ai/config";
import brand from "lib/brand";

const MAX_ATTEMPTS = 4;
/** Provider and gateway errors that usually pass on a second try. */
const RETRY_STATUS = new Set([408, 500, 502, 503, 504, 520, 522, 524, 529]);

/**
 * Provider-neutral conversation used by the agent:
 * - {role: "user", content}
 * - {role: "assistant", content, toolCalls: [{id, name, args}]}
 * - {role: "tool", results: [{id, name, content, isError}]}
 * @typedef {object} AgentMessage
 */

/**
 * One model turn with tools. Not streamed, so the tool calls arrive whole.
 * @param {object} options
 * @param {string} options.system
 * @param {AgentMessage[]} options.messages
 * @param {Array<{name: string, description: string, parameters: object}>} options.tools
 * @param {AbortSignal} [options.signal]
 * @param {(attempt: number, reason: string) => void} [options.onRetry]
 * @returns {Promise<{text: string, toolCalls: Array<{id: string, name: string, args: object}>, truncated?: boolean}>}
 */
export default async function complete({
	system,
	messages,
	tools,
	signal,
	onRetry,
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
	provider,
	extra,
}) {
	const adapter = ADAPTERS[provider.format];
	let maxTokens = aiConfig.value.maxTokens;
	let fixedTokens = false;
	let waitedForLimit = false;
	const wakeUntil = Date.now() + WAKE_LIMIT;
	let waking = false;
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		const request = adapter.request({
			system,
			messages,
			tools,
			model: aiConfig.activeModel(),
			baseUrl: aiConfig.activeBaseUrl(),
			key: aiConfig.getKey(provider.id),
			settings: { ...aiConfig.value, maxTokens },
			providerId: provider.id,
		});
		let response;
		let text;
		try {
			response = await fetch(request.url, {
				method: "POST",
				headers: { ...request.headers, ...extra.headers },
				body: JSON.stringify(request.body),
				signal,
			});
			// The body can drop after the headers arrived: that is a lost
			// connection too, so it is read inside the same retry.
			text = await response.text();
		} catch (error) {
			if (signal?.aborted || error?.name === "AbortError") throw error;
			// Phone networks drop often: wait and try again before giving up.
			if (attempt < MAX_ATTEMPTS) {
				onRetry?.(attempt, "connection lost");
				await sleep(backoff(attempt), signal);
				continue;
			}
			throw error;
		}
		let data = null;
		try {
			data = JSON.parse(text);
		} catch {
			// handled below
		}
		if (response.ok) {
			if (!data && attempt < MAX_ATTEMPTS) {
				onRetry?.(attempt, "incomplete response");
				await sleep(backoff(attempt), signal);
				continue;
			}
			if (!data) throw new Error("The model returned an invalid response");
			extra.answered(response);
			return adapter.parse(data);
		}
		const message =
			data?.error?.message || data?.message || text.slice(0, 300) || "";
		const code = provider.cloud ? data?.error?.code : "";
		if (isFinal(code)) {
			throw requestError(response.status, message, provider, code);
		}
		const affordable = affordableTokens(response.status, message);
		if (!fixedTokens && affordable) {
			fixedTokens = true;
			maxTokens = affordable;
			continue;
		}
		const wait = retryAfterSeconds(response, message);
		if (!waitedForLimit && wait) {
			waitedForLimit = true;
			await sleep(wait * 1000, signal);
			continue;
		}
		if (
			provider.cloud &&
			isWaking(response.status, data) &&
			Date.now() < wakeUntil
		) {
			// Asked with the same request key, so it still counts once.
			if (!waking) onRetry?.(attempt, WAKING);
			waking = true;
			await sleep(WAKE_WAIT, signal);
			attempt--;
			continue;
		}
		if (RETRY_STATUS.has(response.status) && attempt < MAX_ATTEMPTS) {
			onRetry?.(attempt, `${response.status} from the provider`);
			await sleep(backoff(attempt), signal);
			continue;
		}
		throw requestError(response.status, message, provider, code);
	}
	throw new Error("The model did not answer");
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

/**
 * Seconds to wait before retrying a rate-limited (429) request, when the
 * wait is short enough to do it for the user.
 */
export function retryAfterSeconds(response, message) {
	if (response.status !== 429) return 0;
	const header = Number(response.headers?.get?.("retry-after"));
	const match = /retry (?:in|after) (\d+(?:\.\d+)?) ?s/i.exec(message);
	const seconds = header || (match ? Number(match[1]) : 0);
	return seconds > 0 && seconds <= 20 ? Math.ceil(seconds) : 0;
}

/** 1.5 s, 4 s, 8 s: long enough for a gateway to recover. */
export function backoff(attempt) {
	return [1500, 4000, 8000][attempt - 1] || 8000;
}

function sleep(ms, signal) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => {
			clearTimeout(timer);
			reject(new DOMException("Aborted", "AbortError"));
		});
	});
}

/** Turns provider errors into a next step the user can take. */
export function friendlyError(status, answer, provider) {
	// A gateway's error page is HTML: its code says more than its markup.
	const message = /^\s*</.test(answer) ? "" : answer;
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
	if (status === 402) {
		return `${provider.name} has no credit left for this request. Add credit on ${provider.name}, pick a free model, or lower "Max tokens" in Settings › AI Agent.`;
	}
	if (status === 401 || status === 403) {
		return `${provider.name} rejected the API key (${status}: ${message}). Check the key in Settings › AI Agent.`;
	}
	if (status === 429) {
		return `${provider.name} rate limit reached. Wait a moment and try again. ${message}`.trim();
	}
	return `${status}: ${message || "Request failed"}`;
}

export const ADAPTERS = {
	openai: {
		request({
			system,
			messages,
			tools,
			model,
			baseUrl,
			key,
			settings,
			providerId,
		}) {
			const headers = { "content-type": "application/json" };
			if (key) headers.authorization = `Bearer ${key}`;
			if (providerId === "openrouter") headers["X-Title"] = brand.name;
			return {
				url: `${baseUrl}/chat/completions`,
				headers,
				body: {
					model,
					temperature: settings.temperature,
					max_tokens: settings.maxTokens,
					messages: [
						{ role: "system", content: system },
						...toOpenAi(messages),
					],
					tools: tools.map((tool) => ({
						type: "function",
						function: {
							name: tool.name,
							description: tool.description,
							parameters: tool.parameters,
						},
					})),
				},
			};
		},
		parse(data) {
			const choice = data.choices?.[0] || {};
			const message = choice.message || {};
			return {
				truncated: choice.finish_reason === "length",
				text: message.content || "",
				toolCalls: (message.tool_calls || []).map((call) => ({
					id: call.id,
					name: call.function?.name,
					args: parseArgs(call.function?.arguments),
				})),
			};
		},
	},
	anthropic: {
		request({ system, messages, tools, model, baseUrl, key, settings }) {
			return {
				url: `${baseUrl}/messages`,
				headers: {
					"content-type": "application/json",
					"x-api-key": key,
					"anthropic-version": "2023-06-01",
					"anthropic-dangerous-direct-browser-access": "true",
				},
				body: {
					model,
					system,
					max_tokens: settings.maxTokens,
					temperature: settings.temperature,
					messages: toAnthropic(messages),
					tools: tools.map((tool) => ({
						name: tool.name,
						description: tool.description,
						input_schema: tool.parameters,
					})),
				},
			};
		},
		parse(data) {
			const blocks = data.content || [];
			return {
				truncated: data.stop_reason === "max_tokens",
				text: blocks
					.filter((block) => block.type === "text")
					.map((block) => block.text)
					.join(""),
				toolCalls: blocks
					.filter((block) => block.type === "tool_use")
					.map((block) => ({
						id: block.id,
						name: block.name,
						args: block.input || {},
					})),
			};
		},
	},
	gemini: {
		request({ system, messages, tools, model, baseUrl, key, settings }) {
			return {
				url: `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`,
				headers: { "content-type": "application/json", "x-goog-api-key": key },
				body: {
					systemInstruction: { parts: [{ text: system }] },
					generationConfig: {
						temperature: settings.temperature,
						maxOutputTokens: settings.maxTokens,
					},
					contents: toGemini(messages),
					tools: [
						{
							functionDeclarations: tools.map((tool) => ({
								name: tool.name,
								description: tool.description,
								parameters: geminiSchema(tool.parameters),
							})),
						},
					],
				},
			};
		},
		parse(data) {
			const candidate = data.candidates?.[0] || {};
			const parts = candidate.content?.parts || [];
			return {
				truncated: candidate.finishReason === "MAX_TOKENS",
				text: parts.map((part) => part.text || "").join(""),
				toolCalls: parts
					.filter((part) => part.functionCall)
					.map((part, index) => ({
						id: `call_${Date.now()}_${index}`,
						name: part.functionCall.name,
						args: part.functionCall.args || {},
					})),
			};
		},
	},
};

function toOpenAi(messages) {
	const out = [];
	for (const message of messages) {
		if (message.role === "user") {
			out.push({ role: "user", content: message.content });
		} else if (message.role === "assistant") {
			const entry = { role: "assistant", content: message.content || null };
			if (message.toolCalls?.length) {
				entry.tool_calls = message.toolCalls.map((call) => ({
					id: call.id,
					type: "function",
					function: { name: call.name, arguments: JSON.stringify(call.args) },
				}));
			}
			out.push(entry);
		} else if (message.role === "tool") {
			for (const result of message.results) {
				out.push({
					role: "tool",
					tool_call_id: result.id,
					content: result.content,
				});
			}
		}
	}
	return out;
}

function toAnthropic(messages) {
	return messages.map((message) => {
		if (message.role === "user")
			return { role: "user", content: message.content };
		if (message.role === "assistant") {
			const content = [];
			if (message.content)
				content.push({ type: "text", text: message.content });
			for (const call of message.toolCalls || []) {
				content.push({
					type: "tool_use",
					id: call.id,
					name: call.name,
					input: call.args,
				});
			}
			return { role: "assistant", content };
		}
		return {
			role: "user",
			content: message.results.map((result) => ({
				type: "tool_result",
				tool_use_id: result.id,
				content: result.content,
				is_error: !!result.isError,
			})),
		};
	});
}

function toGemini(messages) {
	return messages.map((message) => {
		if (message.role === "user") {
			return { role: "user", parts: [{ text: message.content }] };
		}
		if (message.role === "assistant") {
			const parts = [];
			if (message.content) parts.push({ text: message.content });
			for (const call of message.toolCalls || []) {
				parts.push({ functionCall: { name: call.name, args: call.args } });
			}
			return { role: "model", parts };
		}
		return {
			role: "user",
			parts: message.results.map((result) => ({
				functionResponse: {
					name: result.name,
					response: { content: result.content },
				},
			})),
		};
	});
}

/** Gemini rejects empty object schemas, so tools without arguments send none. */
function geminiSchema(schema) {
	if (!Object.keys(schema.properties || {}).length) return undefined;
	return schema;
}

function parseArgs(raw) {
	if (!raw) return {};
	if (typeof raw === "object") return raw;
	try {
		return JSON.parse(raw);
	} catch {
		return { unparsedArguments: raw };
	}
}
