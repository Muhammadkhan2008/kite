import anthropic from "./anthropic";
import gemini from "./gemini";
import openai from "./openai";
import responses from "./responses";
import readEvents from "./sse";
import { describeTools, readCalls, toText } from "./textTools";
import { tidyCalls } from "./toolCalls";

export const FORMATS = { openai, responses, anthropic, gemini };
const APIS = { chat: openai, responses, messages: anthropic };

/**
 * One request in the way the provider and model want it.
 * @param {object} options
 * @param {import("../providers").AiProvider} options.provider
 * @param {import("../quirks").Quirks} options.quirks
 * @param {string} options.system
 * @param {import("agent/adapters").AgentMessage[]} options.messages
 * @param {Array<{name: string, description: string, parameters: object}>} options.tools
 * @param {{temperature: number, maxTokens: number}} options.settings
 * @param {boolean} [options.stream]
 */
export function buildRequest({
	provider,
	quirks,
	system,
	messages,
	tools,
	settings,
	model,
	baseUrl,
	key,
	stream = false,
}) {
	const format = formatOf(provider, quirks);
	const inText = quirks.textTools && tools.length > 0;
	const setup = shape(
		inText ? [system, describeTools(tools)].join("\n\n") : system,
		inText ? toText(messages) : messages,
		quirks,
	);
	const request = format.request({
		...setup,
		tools: inText ? [] : tools.map((tool) => withArgument(tool, quirks)),
		model,
		baseUrl: quirks.base || baseUrl,
		key,
		settings: {
			...settings,
			maxTokens: Math.min(
				settings.maxTokens,
				quirks.cap || Number.POSITIVE_INFINITY,
				quirks.room || Number.POSITIVE_INFINITY,
			),
		},
		providerId: provider.id,
		quirks,
		stream: stream || !!quirks.stream,
	});
	return { ...request, format };
}

/** @returns {typeof openai} */
export function formatOf(provider, quirks) {
	if (provider.format !== "openai") return FORMATS[provider.format];
	return APIS[quirks.api] || openai;
}

/**
 * The body as one JSON answer, also when it came as a stream.
 * @returns {object|null}
 */
export function readBody(text, format) {
	try {
		return JSON.parse(text);
	} catch {
		// a stream, a cut answer or a web page
	}
	const events = readEvents(text);
	return events && format.collect(events);
}

/**
 * The model's answer. Calls it wrote as text count too: models do that when
 * their server does not know their way of calling tools.
 */
export function readReply(data, format, { tools, quirks }) {
	const reply = format.parse(data);
	if (!reply.toolCalls.length && tools.length && reply.text) {
		const found = readCalls(reply.text, tools, quirks.textTools);
		reply.text = found.text;
		reply.toolCalls = found.calls;
	}
	reply.toolCalls = tidyCalls(reply.toolCalls, tools);
	return reply;
}

/** Without a system message, its text opens the first message. */
function shape(system, messages, quirks) {
	if (!quirks.noSystem) return { system, messages };
	const [first, ...rest] = messages;
	return {
		system: "",
		messages: [
			{ ...first, content: `${system}\n\n${first?.content || ""}` },
			...rest,
		],
	};
}

/** Some servers refuse a tool that takes no arguments. */
function withArgument(tool, quirks) {
	const { properties } = tool.parameters || {};
	if (!quirks.fullSchemas || Object.keys(properties || {}).length) return tool;
	return {
		...tool,
		parameters: {
			type: "object",
			properties: { note: { type: "string", description: "Leave empty" } },
		},
	};
}
