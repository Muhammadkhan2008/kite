import {
	affordableTokens,
	friendlyError,
	retryAfterSeconds,
} from "agent/adapters";
import aiConfig from "./config";

/**
 * @typedef {{role: "user"|"assistant"|"system", content: string}} ChatMessage
 */

/**
 * Sends a chat request with the user's own key (BYOK) and streams the reply.
 * @param {object} options
 * @param {ChatMessage[]} options.messages
 * @param {(chunk: string, full: string) => void} [options.onToken]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<string>} the full reply
 */
export default async function chat({ messages, onToken, signal }) {
	const provider = aiConfig.activeProvider();
	if (!aiConfig.isReady()) {
		throw new Error(
			`Add your ${provider.name} API key in Settings › AI Assistant first.`,
		);
	}

	let maxTokens = aiConfig.value.maxTokens;
	let response;
	for (let attempt = 0; attempt < 2; attempt++) {
		const request = buildRequest(provider.format, messages, maxTokens);
		response = await fetch(request.url, {
			method: "POST",
			headers: request.headers,
			body: JSON.stringify(request.body),
			signal,
		});
		if (response.ok) break;
		const { status, message } = await readError(response);
		const affordable = affordableTokens(status, message);
		if (attempt === 0 && affordable) {
			maxTokens = affordable;
			continue;
		}
		const wait = retryAfterSeconds(response, message);
		if (attempt === 0 && wait) {
			await new Promise((resolve) => setTimeout(resolve, wait * 1000));
			if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
			continue;
		}
		throw new Error(friendlyError(status, message, provider));
	}

	const extract = DELTA_EXTRACTORS[provider.format];
	if (!response.body?.getReader) {
		const text = extract(await response.json(), true);
		onToken?.(text, text);
		return text;
	}

	let full = "";
	await readSse(response.body, (data) => {
		const chunk = extract(data, false);
		if (!chunk) return;
		full += chunk;
		onToken?.(chunk, full);
	});
	return full;
}

/**
 * Asks once and returns the reply without streaming UI.
 * @param {string} prompt
 * @param {AbortSignal} [signal]
 */
export function ask(prompt, signal) {
	return chat({ messages: [{ role: "user", content: prompt }], signal });
}

/**
 * Sends a tiny request to verify the key and endpoint.
 * @returns {Promise<string>}
 */
export function testConnection() {
	return ask("Reply with the single word: pong");
}

function buildRequest(format, messages, maxTokens) {
	const { systemPrompt, temperature } = aiConfig.value;
	const provider = aiConfig.activeProvider();
	const key = aiConfig.getKey(provider.id);
	const model = aiConfig.activeModel();
	const baseUrl = aiConfig.activeBaseUrl();
	const conversation = messages.filter((message) => message.role !== "system");

	if (format === "anthropic") {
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
				system: systemPrompt,
				max_tokens: maxTokens,
				temperature,
				stream: true,
				messages: conversation,
			},
		};
	}

	if (format === "gemini") {
		return {
			url: `${baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
			headers: {
				"content-type": "application/json",
				"x-goog-api-key": key,
			},
			body: {
				systemInstruction: { parts: [{ text: systemPrompt }] },
				generationConfig: { temperature, maxOutputTokens: maxTokens },
				contents: conversation.map((message) => ({
					role: message.role === "assistant" ? "model" : "user",
					parts: [{ text: message.content }],
				})),
			},
		};
	}

	const headers = { "content-type": "application/json" };
	if (key) headers.authorization = `Bearer ${key}`;
	if (provider.id === "openrouter") {
		headers["X-Title"] = globalThis.BuildInfo?.displayName || "Code editor";
	}
	return {
		url: `${baseUrl}/chat/completions`,
		headers,
		body: {
			model,
			temperature,
			max_tokens: maxTokens,
			stream: true,
			messages: [{ role: "system", content: systemPrompt }, ...conversation],
		},
	};
}

const DELTA_EXTRACTORS = {
	openai(data, whole) {
		const choice = data?.choices?.[0];
		return (whole ? choice?.message?.content : choice?.delta?.content) || "";
	},
	anthropic(data, whole) {
		if (whole) {
			return (data?.content || []).map((part) => part.text || "").join("");
		}
		return data?.type === "content_block_delta" ? data.delta?.text || "" : "";
	},
	gemini(data) {
		return (data?.candidates?.[0]?.content?.parts || [])
			.map((part) => part.text || "")
			.join("");
	},
};

async function readSse(body, onData) {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		buffer += decoder.decode(value, { stream: true });
		const lines = buffer.split(/\r?\n/);
		buffer = lines.pop();
		for (const line of lines) parseLine(line, onData);
	}
	if (buffer) parseLine(buffer, onData);
}

function parseLine(line, onData) {
	if (!line.startsWith("data:")) return;
	const payload = line.slice(5).trim();
	if (!payload || payload === "[DONE]") return;
	try {
		onData(JSON.parse(payload));
	} catch {
		// keep-alive comments and partial frames are not JSON
	}
}

async function readError(response) {
	const text = await response.text().catch(() => "");
	let message = "";
	try {
		const data = JSON.parse(text);
		message =
			data?.error?.message || data?.message || data?.[0]?.error?.message || "";
	} catch {
		// not JSON
	}
	return {
		status: response.status,
		message: message || text.slice(0, 200) || response.statusText,
	};
}
