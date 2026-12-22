import { contentOf } from "./pictures";
import { parseArgs } from "./toolCalls";

/** OpenAI's Responses API: Codex models and servers made for Codex. */
export default {
	request({
		system,
		messages,
		tools,
		model,
		baseUrl,
		key,
		settings,
		quirks = {},
		stream,
	}) {
		const headers = { "content-type": "application/json" };
		if (key) headers.authorization = `Bearer ${key}`;
		const body = {
			model,
			...(system && { instructions: system }),
			input: toItems(messages),
			store: false,
		};
		if (!quirks.noTemperature) body.temperature = settings.temperature;
		if (quirks.tokens !== "none") body.max_output_tokens = settings.maxTokens;
		if (stream) body.stream = true;
		if (tools.length) {
			body.tools = tools.map((tool) => ({
				type: "function",
				name: tool.name,
				description: tool.description,
				parameters: tool.parameters,
				strict: false,
			}));
		}
		return { url: `${baseUrl}/responses`, headers, body };
	},

	parse(data) {
		const items = data.output || [];
		return {
			truncated: data.incomplete_details?.reason === "max_output_tokens",
			text: items
				.filter((item) => item.type === "message")
				.flatMap((item) => item.content || [])
				.map((part) => part.text || "")
				.join(""),
			toolCalls: items
				.filter((item) => item.type === "function_call")
				.map((item) => ({
					id: item.call_id || item.id,
					name: item.name,
					args: parseArgs(item.arguments),
				})),
		};
	},

	collect(events) {
		const done = [];
		let last = {};
		let text = "";
		for (const event of events) {
			if (event.type === "error" || event.error) {
				return { error: event.error || event };
			}
			if (event.response?.error) return { error: event.response.error };
			if (event.response) last = event.response;
			if (event.type === "response.output_item.done") done.push(event.item);
			if (event.type === "response.output_text.delta") text += event.delta;
		}
		// Relays often leave the list out of the last event.
		if (last.output?.length) return last;
		if (!done.length && text) {
			done.push({ type: "message", content: [{ text }] });
		}
		return { ...last, output: done };
	},

	delta: (event) =>
		event.type === "response.output_text.delta" ? event.delta || "" : "",
};

function toItems(messages) {
	const items = [];
	for (const message of messages) {
		if (message.role === "user") {
			const content = contentOf(
				message,
				(text) => ({ type: "input_text", text }),
				(image_url) => ({ type: "input_image", image_url }),
			);
			items.push({ role: "user", content });
		} else if (message.role === "assistant") {
			if (message.content) {
				items.push({ role: "assistant", content: message.content });
			}
			for (const call of message.toolCalls || []) {
				items.push({
					type: "function_call",
					call_id: call.id,
					name: call.name,
					arguments: JSON.stringify(call.args),
				});
			}
		} else if (message.role === "tool") {
			for (const result of message.results) {
				items.push({
					type: "function_call_output",
					call_id: result.id,
					output: result.content,
				});
			}
		}
	}
	return items;
}
