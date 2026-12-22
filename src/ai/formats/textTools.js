import { looseJson, parseArgs, toolName } from "./toolCalls";

/**
 * Tool calling for models and servers that have none: the tools are described
 * in the system message, calls are read from the answer and results go back
 * as plain text.
 */

/** @returns {string} what to add to the system message */
export function describeTools(tools) {
	return [
		"## Tools",
		"To use a tool, write a block exactly like this, with valid JSON inside:",
		'<tool_call>\n{"name": "tool_name", "arguments": {"argument": "value"}}\n</tool_call>',
		"Write one block for each call and stop after the last one. The results come in the next message as <tool_result>. Never write a <tool_result> yourself. When the task is done, answer in plain text without a block.",
		"The tools, with their arguments (? means optional):",
		...tools.map(describe),
	].join("\n\n");
}

function describe({ name, description, parameters }) {
	const required = new Set(parameters?.required || []);
	const list = Object.entries(parameters?.properties || {}).map(
		([key, value]) => {
			const kind = kindOf(value);
			const note = value.description ? ` — ${value.description}` : "";
			return `  - ${key}${required.has(key) ? "" : "?"} (${kind})${note}`;
		},
	);
	return [`- ${name}: ${description}`, ...list].join("\n");
}

/** @returns {string} the type in words, lists with what their entries hold */
function kindOf({ type, enum: choices, items }) {
	if (choices) return choices.join("|");
	if (type !== "array" || !items?.properties) return type || "any";
	const fields = Object.entries(items.properties).map(
		([name, value]) => `"${name}": ${kindOf(value)}`,
	);
	return `list of {${fields.join(", ")}}`;
}

/** The conversation without tool messages. */
export function toText(messages) {
	return messages.map((message) => {
		if (message.role === "assistant") {
			const calls = (message.toolCalls || []).map(
				({ name, args }) =>
					`<tool_call>\n${JSON.stringify({ name, arguments: args })}\n</tool_call>`,
			);
			return {
				role: "assistant",
				content: [message.content, ...calls].filter(Boolean).join("\n"),
			};
		}
		if (message.role !== "tool") return message;
		return {
			role: "user",
			content: message.results
				.map(
					({ name, content, isError }) =>
						`<tool_result name="${name}"${isError ? ' error="true"' : ""}>\n${content}\n</tool_result>`,
				)
				.join("\n"),
		};
	});
}

/** The ways models write a call as text, by the marks around it. */
const SHAPES = [
	// Qwen, Hermes and most others; also what Kite asks for.
	{
		marks: /<tool_call>\s*([\s\S]*?)\s*(?:<\/tool_call>|(?=<tool_call>)|$)/g,
		read: ([, body]) => fromJson(body) || fromTags(body),
	},
	// Kimi
	{
		marks:
			/<\|tool_call_begin\|>\s*([\w.:-]+)\s*<\|tool_call_argument_begin\|>\s*([\s\S]*?)\s*(?:<\|tool_call_end\|>|$)/g,
		read: ([, name, args]) => ({ name, args: parseArgs(args) }),
	},
	// DeepSeek
	{
		marks:
			/<｜tool▁call▁begin｜>(?:function<｜tool▁sep｜>)?\s*([\w.-]+)\s*(?:<｜tool▁sep｜>|\n)\s*(?:```json)?\s*([\s\S]*?)\s*(?:```)?\s*(?:<｜tool▁call▁end｜>|$)/g,
		read: ([, name, args]) => ({ name, args: parseArgs(args) }),
	},
	// Mistral
	{
		marks: /\[TOOL_CALLS\]\s*(\[[\s\S]*\])/g,
		read: ([, list]) => (looseJson(list) || []).map(fromObject),
	},
	// Llama
	{
		marks: /<\|python_tag\|>\s*(\{[\s\S]*\})/g,
		read: ([, body]) => fromJson(body),
	},
	// Qwen3-Coder and MiniMax without the outer tag
	{
		marks:
			/<(?:function=[\w.-]+|invoke name="[^"]+")>[\s\S]*?(?:<\/function>|<\/invoke>|$)/g,
		read: ([body]) => fromTags(body),
	},
];

/**
 * Reads the calls a model wrote as text.
 * @param {string} text
 * @param {Array<{name: string}>} tools
 * @param {boolean} [asked] the model was told to write them as text, so a
 *   lone JSON object also counts
 * @returns {{text: string, calls: Array<{name: string, args: object}>}}
 */
export function readCalls(text, tools, asked = false) {
	// Small models go on and invent the result: nothing after it is real.
	const own = text.split(/<tool_result\b/)[0];
	for (const { marks, read } of SHAPES) {
		const matches = [...own.matchAll(marks)];
		const calls = matches
			.flatMap((match) => read(match) || [])
			.filter((call) => isTool(call, tools));
		if (!calls.length) continue;
		return { text: own.slice(0, matches[0].index).trim(), calls };
	}
	if (asked) {
		const block = /^(?:```(?:json)?\s*)?(\{[\s\S]*\})\s*(?:```)?$/.exec(
			own.trim(),
		);
		const call = block && fromJson(block[1]);
		if (call && isTool(call, tools)) return { text: "", calls: [call] };
	}
	return { text: asked ? own.trim() : text, calls: [] };
}

function isTool(call, tools) {
	if (!call?.name) return false;
	const name = toolName(call.name, tools);
	return tools.some((tool) => tool.name === name);
}

function fromJson(body) {
	const start = body.indexOf("{");
	const value = start < 0 ? null : looseJson(body.slice(start));
	return value ? fromObject(value) : null;
}

function fromObject(value) {
	const call = value?.function?.name ? value.function : value;
	if (typeof call?.name !== "string") return null;
	return {
		name: call.name,
		args: parseArgs(call.arguments ?? call.parameters ?? call.input),
	};
}

/** `<function=name><parameter=key>value</parameter></function>` */
function fromTags(body) {
	const name = /<(?:function=|invoke name=")([\w.-]+)/.exec(body)?.[1];
	if (!name) return null;
	const args = {};
	const parts =
		/<parameter(?:=| name=")([\w.-]+)"?>\n?([\s\S]*?)\n?(?:<\/parameter>|(?=<parameter)|$)/g;
	for (const [, key, value] of body.matchAll(parts)) args[key] = value;
	return { name, args };
}
