import {
	affordableTokens,
	requestError,
	sleep,
	unreachable,
} from "agent/adapters";
import cloudRequest, { isFinal } from "./cloudRequest";
import { modelAwake } from "./cloudWake";
import aiConfig from "./config";
import { hiddenFailure, readFailure } from "./failure";
import { buildRequest, readBody } from "./formats";
import { hasPictures } from "./formats/pictures";
import { readLine } from "./formats/sse";
import providerFetch from "./providerFetch";
import learner from "./quirks";
import rateLimitWait from "./rateLimit";

/**
 * @typedef {{role: "user"|"assistant"|"system", content: string, images?: string[]}} ChatMessage
 */

/**
 * Sends a chat request with the user's own key (BYOK) and streams the reply.
 * @param {object} options
 * @param {ChatMessage[]} options.messages
 * @param {string} [options.rules] of the project, added to the system prompt
 * @param {string} [options.system] instead of the user's system prompt
 * @param {string} [options.model] instead of the active model
 * @param {{temperature?: number, maxTokens?: number}} [options.settings]
 * @param {(chunk: string, full: string) => void} [options.onToken]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<string>} the full reply
 */
export default async function chat({ onToken, signal, ...question }) {
	const provider = aiConfig.activeProvider();
	if (!aiConfig.isReady()) {
		throw new Error(
			`Add your ${provider.name} API key in Settings › AI Assistant first.`,
		);
	}

	const extra = cloudRequest(provider, signal);
	try {
		const answer = await request({ ...question, signal, provider, extra });
		return await read({ ...answer, provider, onToken });
	} finally {
		extra.end();
	}
}

/**
 * Sends it again after a short rate limit, with fewer tokens, or in the way
 * the provider asked for.
 */
async function request({
	messages,
	rules,
	system = aiConfig.value.systemPrompt,
	model = aiConfig.activeModel(),
	settings,
	signal,
	provider,
	extra,
}) {
	const baseUrl = aiConfig.activeBaseUrl();
	const { temperature, ...limits } = { ...aiConfig.value, ...settings };
	const server = learner(provider, baseUrl, model, hasPictures(messages));
	let { maxTokens } = limits;
	for (let attempt = 0; attempt < 2; attempt++) {
		const { url, headers, body, format } = buildRequest({
			provider,
			quirks: server.quirks,
			system: [system, rules].filter(Boolean).join("\n\n"),
			messages: messages.filter((message) => message.role !== "system"),
			tools: [],
			settings: { temperature, maxTokens },
			model,
			baseUrl,
			key: aiConfig.getKey(provider.id),
			stream: true,
		});
		const init = {
			method: "POST",
			headers: { ...headers, ...extra.headers },
			body: JSON.stringify(body),
			signal,
		};
		const response = await send(provider, url, init);
		const page = /text\/html/i.test(typeOf(response));
		if (response.ok && (provider.cloud || !page)) {
			extra.answered(response);
			return { response, format, server };
		}
		const text = await response.text().catch(() => "");
		const data = readBody(text, format);
		const failure = page
			? hiddenFailure(text, data) || readFailure(response.status, text, data)
			: readFailure(response.status, text, data);
		const { status, message } = failure;
		const code = provider.cloud ? data?.error?.code || "" : "";
		if (isFinal(code)) throw requestError(status, message, provider, code);
		if (server.adapt(failure)) {
			attempt--;
			continue;
		}
		const affordable = affordableTokens(status, message);
		if (attempt === 0 && affordable) {
			maxTokens = affordable;
			continue;
		}
		const wait = provider.cloud
			? 0
			: rateLimitWait(status, response.headers, message);
		if (attempt === 0 && wait) {
			await sleep(wait * 1000, signal);
			continue;
		}
		throw requestError(status, message || response.statusText, provider, code);
	}
	throw new Error("The model did not answer");
}

async function send(provider, url, init) {
	if (provider.cloud) return modelAwake(url, init);
	try {
		return await providerFetch(provider, url, init);
	} catch (error) {
		if (init.signal?.aborted || error?.name === "AbortError") throw error;
		throw unreachable(error, provider, url);
	}
}

/** The reply, streamed when the server streams it. */
async function read({ response, format, server, provider, onToken }) {
	// Kite Cloud and some self-hosted servers answer with one JSON object
	// although a stream was asked for.
	const whole = /application\/json/i.test(typeOf(response));
	if (whole || !response.body?.getReader) {
		const text = await response.text();
		const data = readBody(text, format);
		const failure = provider.cloud ? null : hiddenFailure(text, data);
		if (failure) throw requestError(failure.status, failure.message, provider);
		const reply = data ? format.parse(data).text : "";
		server.keep();
		onToken?.(reply, reply);
		return reply;
	}

	let full = "";
	let failed = null;
	await readSse(response.body, (event) => {
		if (event.error) failed = event;
		const chunk = format.delta(event);
		if (!chunk) return;
		full += chunk;
		onToken?.(chunk, full);
	});
	if (failed && !full) {
		const { status, message } = hiddenFailure("", failed) || {};
		throw requestError(status || 502, message || "", provider);
	}
	server.keep();
	return full;
}

function typeOf(response) {
	return response.headers?.get?.("content-type") || "";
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
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>}
 */
export function testConnection(signal) {
	return ask("Reply with the single word: pong", signal);
}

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
		for (const line of lines) readLine(line, onData);
	}
	if (buffer) readLine(buffer, onData);
}
