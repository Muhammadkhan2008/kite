import { contentOf } from "./pictures";
import { parseArgs } from "./toolCalls";

/** Anthropic's Messages API: Claude, and servers made for Claude Code. */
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
		const headers = {
			"content-type": "application/json",
			"x-api-key": key,
			"anthropic-version": "2023-06-01",
			"anthropic-dangerous-direct-browser-access": "true",
		};
		// Servers of others that speak this API read the key from either.
		if (providerId !== "anthropic" && key) {
			headers.authorization = `Bearer ${key}`;
		}
		const body = { model, max_tokens: settings.maxTokens };
		if (system) body.system = system;
		if (!quirks.noTemperature) body.temperature = settings.temperature;
		if (stream) body.stream = true;
		body.messages = toAnthropic(messages);
		if (tools.length) {
			body.tools = tools.map((tool) => ({
				name: tool.name,
				description: tool.description,
				input_schema: tool.parameters,
			}));
			if (!quirks.noCache) remember(body);
		}
		return { url: `${baseUrl}/messages`, headers, body };
	},

	parse(data) {
		const blocks = Array.isArray(data.content) ? data.content : [];
		const thought = blocks.map((block) => block.thinking || "").join("");
		return {
			...(thought && { thought }),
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

	collect(events) {
		const content = [];
		let stop_reason = null;
		let usage;
		for (const event of events) {
			if (event.type === "error" || event.error) return { error: event.error };
			const { index, delta } = event;
			// What was read comes first, what was written with the end.
			const counted = event.message?.usage || event.usage;
			if (counted) usage = { ...usage, ...known(counted) };
			if (event.type === "content_block_start") {
				content[index] = { ...event.content_block, json: "" };
			} else if (event.type === "content_block_delta" && content[index]) {
				if (delta.text) content[index].text += delta.text;
				if (delta.thinking) {
					content[index].thinking =
						(content[index].thinking || "") + delta.thinking;
				}
				if (delta.partial_json) content[index].json += delta.partial_json;
			} else if (event.type === "message_delta") {
				stop_reason = delta?.stop_reason || stop_reason;
			}
		}
		return {
			stop_reason,
			usage,
			content: content
				.filter(Boolean)
				.map(({ json, ...block }) =>
					json ? { ...block, input: parseArgs(json) } : block,
				),
		};
	},

	delta: (event) =>
		event.type === "content_block_delta" ? event.delta?.text || "" : "",
};

/** Some servers name every number at the end again, as 0 or null. */
function known(usage) {
	return Object.fromEntries(Object.entries(usage).filter(([, it]) => it));
}

/**
 * The agent sends the whole conversation again with every step. Marked like
 * this, Claude reads what it already saw from its cache, at a tenth of the
 * price: the tools with the system text, and everything up to now.
 */
function remember(body) {
	const mark = { cache_control: { type: "ephemeral" } };
	if (body.system) {
		body.system = [{ type: "text", text: body.system, ...mark }];
	}
	const last = body.messages.at(-1);
	if (typeof last?.content === "string" && last.content) {
		last.content = [{ type: "text", text: last.content, ...mark }];
	} else if (last?.role === "user" && last.content.length) {
		Object.assign(last.content.at(-1), mark);
	}
}

function toAnthropic(messages) {
	return messages.map((message) => {
		if (message.role === "user") {
			const content = contentOf(
				message,
				(text) => ({ type: "text", text }),
				(_, media_type, data) => ({
					type: "image",
					source: { type: "base64", media_type, data },
				}),
			);
			return { role: "user", content };
		}
		if (message.role === "assistant") {
			const content = [];
			if (message.content) {
				content.push({ type: "text", text: message.content });
			}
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
