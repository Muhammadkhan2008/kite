import aiConfig from "ai/config";
import brand from "lib/brand";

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
 * @returns {Promise<{text: string, toolCalls: Array<{id: string, name: string, args: object}>}>}
 */
export default async function complete({ system, messages, tools, signal }) {
	const provider = aiConfig.activeProvider();
	if (!aiConfig.isReady()) {
		throw new Error(
			`Add your ${provider.name} API key in Settings › AI Assistant first.`,
		);
	}
	const adapter = ADAPTERS[provider.format];
	let maxTokens = aiConfig.value.maxTokens;
	for (let attempt = 0; attempt < 2; attempt++) {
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
		const response = await fetch(request.url, {
			method: "POST",
			headers: request.headers,
			body: JSON.stringify(request.body),
			signal,
		});
		const text = await response.text();
		let data = null;
		try {
			data = JSON.parse(text);
		} catch {
			// handled below
		}
		if (response.ok) {
			if (!data) throw new Error("The model returned an invalid response");
			return adapter.parse(data);
		}
		const message =
			data?.error?.message || data?.message || text.slice(0, 300) || "";
		const affordable = affordableTokens(response.status, message);
		if (attempt === 0 && affordable) {
			maxTokens = affordable;
			continue;
		}
		const wait = retryAfterSeconds(response, message);
		if (attempt === 0 && wait) {
			await sleep(wait * 1000, signal);
			continue;
		}
		throw new Error(friendlyError(response.status, message, provider));
	}
	throw new Error("The model did not answer");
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
export function friendlyError(status, message, provider) {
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
			const message = data.choices?.[0]?.message || {};
			return {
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
			const parts = data.candidates?.[0]?.content?.parts || [];
			return {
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
