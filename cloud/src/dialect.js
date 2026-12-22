/**
 * How a provider wants its Chat Completions requests, when that differs from
 * the usual way. Learned from its own refusals and kept while the server
 * runs, so an admin can add nearly any OpenAI-compatible provider.
 * @typedef {{tokens?: "max_completion_tokens"|"none", cap?: number, noTemperature?: boolean, stream?: boolean, noSystem?: boolean, reasoning?: "none"}} Dialect
 */

const NO = /not (be )?(support|allow|permit|enabl|accept|compatible)|unsupported|unrecognized|unknown|unexpected|invalid|extra (inputs|fields)|deprecated/i;

/**
 * @param {object} body the standard request
 * @param {Dialect} dialect
 */
export function speak(body, dialect) {
	const { max_tokens: wanted, temperature, messages, ...rest } = body;
	const out = { ...rest, messages };
	const limit = wanted && Math.min(wanted, dialect.cap || Infinity);
	if (limit && dialect.tokens !== "none") out[dialect.tokens || "max_tokens"] = limit;
	if (temperature !== undefined && !dialect.noTemperature) out.temperature = temperature;
	if (dialect.stream) out.stream = true;
	if (dialect.reasoning === "none") {
		out.messages = out.messages.map(({ reasoning_content, reasoning_details, ...message }) => message);
	}
	if (dialect.noSystem && messages[0]?.role === "system") {
		const [system, first, ...others] = out.messages;
		const content = [system.content, first?.content].filter(Boolean).join("\n\n");
		out.messages = [{ ...first, role: "user", content }, ...others];
	}
	return out;
}

/**
 * @param {string} message the provider's refusal
 * @param {Dialect} dialect what was used
 * @returns {Dialect|null} what to try next, or null when nothing would help
 */
export function learn(message, dialect) {
	const change = tokens(message, dialect) || other(message, dialect);
	return change ? { ...dialect, ...change } : null;
}

function tokens(message, dialect) {
	if (!/max_(completion_)?tokens/i.test(message)) return null;
	const cap = Number(
		(/\[\s*\d+\s*,\s*(\d{3,7})\s*\]/.exec(message) ||
			/(?:at most|less than or equal to|<=|not exceed|maximum(?: value| allowed)?(?: is| of|:)?)[^\d]{0,12}(\d{3,7})/i.exec(message) ||
			[])[1],
	);
	if (cap && cap !== dialect.cap) return { cap };
	if (!dialect.tokens && /max_completion_tokens/i.test(message)) {
		return { tokens: "max_completion_tokens" };
	}
	return NO.test(message) && dialect.tokens !== "none" ? { tokens: "none" } : null;
}

function other(message, dialect) {
	if (/temperature/i.test(message)) return dialect.noTemperature ? null : { noTemperature: true };
	if (/reasoning_(content|details)/i.test(message)) {
		return dialect.reasoning || !NO.test(message) ? null : { reasoning: "none" };
	}
	if (/(system|developer)[^.]{0,60}(not (support|enabl|allow)|unsupported)/i.test(message)) {
		return dialect.noSystem ? null : { noSystem: true };
	}
	const streams = /\bstream/i.test(message) && /must|only|require|set to true/i.test(message);
	return streams && !dialect.stream ? { stream: true } : null;
}

/** The answer as one object, also when the provider sent it as a stream. */
export function readAnswer(text) {
	try {
		return JSON.parse(text);
	} catch {
		// a stream, or not an answer
	}
	const message = { role: "assistant", content: "" };
	const calls = [];
	let finish = null;
	let last = null;
	let usage;
	for (const line of text.split(/\r?\n/)) {
		const event = line.startsWith("data:") ? parse(line.slice(5)) : null;
		if (!event) continue;
		if (event.error) return event;
		last = event;
		usage = event.usage || usage;
		const choice = event.choices?.[0];
		finish = choice?.finish_reason || finish;
		const delta = choice?.delta || {};
		message.content += delta.content || "";
		if (delta.reasoning_content) {
			message.reasoning_content = (message.reasoning_content || "") + delta.reasoning_content;
		}
		for (const part of delta.tool_calls || []) addPart(calls, part);
	}
	if (!last) return null;
	if (calls.length) message.tool_calls = calls.filter(Boolean);
	return { id: last.id, model: last.model, choices: [{ index: 0, message, finish_reason: finish }], usage };
}

function addPart(calls, part) {
	let index = part.index ?? Math.max(0, calls.length - 1);
	if (calls[index]?.id && part.id && calls[index].id !== part.id) index = calls.length;
	calls[index] ??= { type: "function", function: { name: "", arguments: "" } };
	const call = calls[index];
	if (part.id) call.id = part.id;
	call.function.name ||= part.function?.name || "";
	call.function.arguments += part.function?.arguments || "";
}

function parse(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}
