import brand from "lib/brand";
import { contentOf } from "./pictures";
import { newCallId, parseArgs } from "./toolCalls";

/** Where servers put what the model thinks. */
const THOUGHTS = ["reasoning_content", "reasoning_details", "reasoning"];

/** Providers that tell what a streamed answer cost only on request. */
const COUNTS_WHEN_ASKED = new Set(["openai", "groq", "deepseek", "ollama"]);

/** Chat Completions: OpenAI and nearly every other provider. */
export default {
	request({
		system,
		messages,
		tools,
		model,
		baseUrl,
		key,
		settings,
		providerId,
		quirks = {},
		stream,
	}) {
		const headers = { "content-type": "application/json" };
		if (key) headers.authorization = `Bearer ${key}`;
		if (providerId === "openrouter") headers["X-Title"] = brand.name;
		const body = { model };
		if (!quirks.noTemperature) body.temperature = settings.temperature;
		if (quirks.tokens !== "none") {
			body[quirks.tokens || "max_tokens"] = settings.maxTokens;
		}
		if (stream) body.stream = true;
		// Others count without being asked, or refuse a word they do not know.
		if (stream && COUNTS_WHEN_ASKED.has(providerId) && !quirks.noCount) {
			body.stream_options = { include_usage: true };
		}
		const source = `${providerId}|${model}`;
		body.messages = [
			...(system ? [{ role: "system", content: system }] : []),
			...toOpenAi(messages, quirks, source),
		];
		if (tools.length) {
			body.tools = tools.map((tool) => ({
				type: "function",
				function: {
					name: tool.name,
					description: tool.description,
					parameters: tool.parameters,
				},
			}));
		}
		return { url: `${baseUrl}/chat/completions`, headers, body };
	},

	parse(data) {
		const choice = data.choices?.[0] || {};
		const message = choice.message || {};
		const thought = message.reasoning_content || message.reasoning;
		const calls = message.tool_calls || oldCall(message);
		const toolCalls = calls.map((call) => ({
			id: call.id,
			name: call.function?.name,
			args: parseArgs(call.function?.arguments),
			// Gemini signs its calls and wants the signature back.
			...(call.extra_content && { extra: call.extra_content }),
		}));
		const broken = toolCalls.some((call) => "unparsedArguments" in call.args);
		return {
			truncated:
				choice.finish_reason === "length" || (broken && !choice.finish_reason),
			text: textOf(message.content),
			toolCalls,
			...(thought && { thought: textOf(thought) }),
			...(toolCalls.length && thoughts(message)),
		};
	},

	/** A stream put together to the answer it would have been without one. */
	collect(events) {
		const message = { content: "", tool_calls: [] };
		let finish = null;
		let usage;
		for (const event of events) {
			if (event.error) return event;
			usage = event.usage || event.x_groq?.usage || usage;
			const choice = event.choices?.[0];
			if (!choice) continue;
			finish = choice.finish_reason || finish;
			const delta = choice.delta || choice.message || {};
			message.content += textOf(delta.content);
			for (const name of THOUGHTS) {
				if (!delta[name]) continue;
				message[name] = message[name]
					? message[name].concat(delta[name])
					: delta[name];
			}
			for (const part of delta.tool_calls || []) {
				addPart(message.tool_calls, part);
			}
		}
		const tool_calls = message.tool_calls.filter(Boolean);
		return {
			choices: [{ message: { ...message, tool_calls }, finish_reason: finish }],
			usage,
		};
	},

	/** The new text in one event of a stream. */
	delta: (event) => textOf(event.choices?.[0]?.delta?.content),
};

/** Some servers number every call 0, or do not number them at all. */
function addPart(calls, part) {
	let index = part.index ?? Math.max(0, calls.length - 1);
	if (calls[index]?.id && part.id && calls[index].id !== part.id) {
		index = calls.length;
	}
	calls[index] ??= { function: { name: "", arguments: "" } };
	const call = calls[index];
	const { name, arguments: args } = part.function || {};
	if (part.id) call.id = part.id;
	if (part.extra_content) call.extra_content = part.extra_content;
	if (name && call.function.name !== name) call.function.name += name;
	if (args) {
		call.function.arguments +=
			typeof args === "string" ? args : JSON.stringify(args);
	}
}

/** The way before tool_calls, still used by a few servers. */
function oldCall({ function_call: call }) {
	return call?.name ? [{ id: "", function: call }] : [];
}

/** Text comes as a string or as a list of parts. */
function textOf(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((part) => part?.text || "").join("");
}

/** Kimi, DeepSeek and OpenRouter want the thoughts back with the results. */
function thoughts({ reasoning_content, reasoning_details }) {
	if (!reasoning_content && !reasoning_details) return null;
	return {
		carry: {
			...(reasoning_content && { reasoning_content }),
			...(reasoning_details && { reasoning_details }),
		},
	};
}

function toOpenAi(messages, quirks, source) {
	const out = [];
	const id = (value) => (quirks.shortIds ? newCallId(value) : value);
	for (const message of messages) {
		if (message.role === "user") {
			const content = contentOf(
				message,
				(text) => ({ type: "text", text }),
				(url) => ({ type: "image_url", image_url: { url } }),
			);
			out.push({ role: "user", content });
		} else if (message.role === "assistant") {
			const blank = quirks.noNull ? " " : null;
			const entry = { role: "assistant", content: message.content || blank };
			if (message.toolCalls?.length) {
				entry.tool_calls = message.toolCalls.map((call) => ({
					id: id(call.id),
					type: "function",
					function: { name: call.name, arguments: JSON.stringify(call.args) },
					...(call.extra &&
						message.source === source && { extra_content: call.extra }),
				}));
				addThoughts(entry, message, quirks, source);
			}
			out.push(entry);
		} else if (message.role === "tool") {
			for (const result of message.results) {
				out.push({
					role: "tool",
					tool_call_id: id(result.id),
					content: result.content || (quirks.noNull ? " " : ""),
				});
			}
		}
	}
	return out;
}

/** Only the model that had the thoughts gets them back. */
function addThoughts(entry, message, quirks, source) {
	if (quirks.reasoning === "none") return;
	if (message.carry && message.source === source) {
		Object.assign(entry, message.carry);
	} else if (quirks.reasoning === "always") {
		entry.reasoning_content = " ";
	}
}
