import { contentOf } from "./pictures";
import { newCallId } from "./toolCalls";

/** Google's own API. */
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
		const action = stream ? "streamGenerateContent?alt=sse" : "generateContent";
		const body = {
			systemInstruction: { parts: [{ text: system }] },
			generationConfig: {
				...(!quirks.noTemperature && { temperature: settings.temperature }),
				maxOutputTokens: settings.maxTokens,
			},
			contents: toGemini(messages, `${providerId}|${model}`),
		};
		if (tools.length) {
			body.tools = [
				{
					functionDeclarations: tools.map((tool) => ({
						name: tool.name,
						description: tool.description,
						parameters: geminiSchema(tool.parameters),
					})),
				},
			];
		}
		return {
			url: `${baseUrl}/models/${encodeURIComponent(model)}:${action}`,
			headers: { "content-type": "application/json", "x-goog-api-key": key },
			body,
		};
	},

	parse(data) {
		const candidate = data.candidates?.[0] || {};
		const parts = candidate.content?.parts || [];
		const toolCalls = parts
			.filter((part) => part.functionCall)
			.map((part) => ({
				id: newCallId(),
				name: part.functionCall.name,
				args: part.functionCall.args || {},
			}));
		const thought = parts
			.map((part) => (part.thought && part.text) || "")
			.join("");
		return {
			...(thought && { thought }),
			truncated: candidate.finishReason === "MAX_TOKENS",
			text: spoken(parts),
			toolCalls,
			// Gemini 3 refuses results of calls that lost their signature.
			...(parts.some((part) => part.thoughtSignature) && { carry: { parts } }),
		};
	},

	collect(events) {
		const failed = events.find((event) => event.error);
		if (failed) return failed;
		const parts = events.flatMap(
			(event) => event.candidates?.[0]?.content?.parts || [],
		);
		const finishReason = events
			.map((event) => event.candidates?.[0]?.finishReason)
			.filter(Boolean)
			.pop();
		return {
			candidates: [{ content: { parts }, finishReason }],
			usageMetadata: events.findLast((event) => event.usageMetadata)
				?.usageMetadata,
		};
	},

	delta: (event) => spoken(event.candidates?.[0]?.content?.parts || []),
};

/** The answer without the model's thoughts. */
function spoken(parts) {
	return parts
		.filter((part) => !part.thought)
		.map((part) => part.text || "")
		.join("");
}

function toGemini(messages, source) {
	return messages.map((message) => {
		if (message.role === "user") {
			const parts = contentOf(
				message,
				(text) => ({ text }),
				(_, mimeType, data) => ({ inlineData: { mimeType, data } }),
			);
			return {
				role: "user",
				parts: Array.isArray(parts) ? parts : [{ text: parts }],
			};
		}
		if (message.role === "assistant") {
			if (message.carry?.parts && message.source === source) {
				return { role: "model", parts: message.carry.parts };
			}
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
