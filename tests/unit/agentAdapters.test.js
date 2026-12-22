import { describe, expect, it, vi } from "vitest";

vi.mock("ai/config", () => ({ default: {} }));

const { ADAPTERS } = await import("agent/adapters");

const messages = [
	{ role: "user", content: "make a file" },
	{
		role: "assistant",
		content: "ok",
		toolCalls: [
			{ id: "t1", name: "write_file", args: { path: "a.txt", content: "hi" } },
		],
	},
	{
		role: "tool",
		results: [
			{ id: "t1", name: "write_file", content: "Wrote a.txt", isError: false },
		],
	},
];
const tools = [
	{
		name: "write_file",
		description: "write",
		parameters: {
			type: "object",
			properties: { path: { type: "string" } },
			required: ["path"],
		},
	},
	{
		name: "get_editor_state",
		description: "state",
		parameters: { type: "object", properties: {}, required: [] },
	},
];
const base = {
	system: "sys",
	messages,
	tools,
	model: "m",
	baseUrl: "https://x/v1",
	key: "k",
	settings: { temperature: 0, maxTokens: 10 },
	providerId: "openai",
};

describe("agent adapters", () => {
	it("builds OpenAI tool calls and tool results", () => {
		const { body, url } = ADAPTERS.openai.request(base);
		expect(url).toBe("https://x/v1/chat/completions");
		expect(body.messages[0]).toEqual({ role: "system", content: "sys" });
		expect(body.messages[2].tool_calls[0].function).toEqual({
			name: "write_file",
			arguments: JSON.stringify({ path: "a.txt", content: "hi" }),
		});
		expect(body.messages[3]).toEqual({
			role: "tool",
			tool_call_id: "t1",
			content: "Wrote a.txt",
		});
		expect(body.tools[0].type).toBe("function");
	});

	it("parses OpenAI tool calls", () => {
		const parsed = ADAPTERS.openai.parse({
			choices: [
				{
					message: {
						content: null,
						tool_calls: [
							{
								id: "c",
								function: { name: "read_file", arguments: '{"path":"x"}' },
							},
						],
					},
				},
			],
		});
		expect(parsed).toEqual({
			truncated: false,
			text: "",
			toolCalls: [{ id: "c", name: "read_file", args: { path: "x" } }],
		});
	});

	it("builds Anthropic tool_use and tool_result blocks", () => {
		const { body, headers } = ADAPTERS.anthropic.request(base);
		expect(headers["x-api-key"]).toBe("k");
		const cache_control = { type: "ephemeral" };
		expect(body.system).toEqual([{ type: "text", text: "sys", cache_control }]);
		expect(body.messages[1].content[1]).toEqual({
			type: "tool_use",
			id: "t1",
			name: "write_file",
			input: { path: "a.txt", content: "hi" },
		});
		expect(body.messages[2]).toEqual({
			role: "user",
			content: [
				{
					type: "tool_result",
					tool_use_id: "t1",
					content: "Wrote a.txt",
					is_error: false,
					cache_control,
				},
			],
		});
		expect(body.tools[0].input_schema.required).toEqual(["path"]);
	});

	it("marks only the end of the agent's conversation for Claude's cache", () => {
		const marks = (change) =>
			JSON.stringify(
				ADAPTERS.anthropic.request({ ...base, ...change }).body,
			).split("cache_control").length - 1;
		expect(marks({})).toBe(2);
		const messages = [
			...base.messages,
			{ role: "assistant", content: "Done", toolCalls: [] },
			{ role: "user", content: "And now?" },
		];
		expect(marks({ messages })).toBe(2);
		expect(
			ADAPTERS.anthropic.request({ ...base, messages }).body.messages.at(-1),
		).toEqual({
			role: "user",
			content: [
				{
					type: "text",
					text: "And now?",
					cache_control: { type: "ephemeral" },
				},
			],
		});
		// A short question without tools is not worth the price of writing it.
		expect(marks({ tools: [] })).toBe(0);
		// Kite learned that this server does not know the marks.
		expect(marks({ quirks: { noCache: true } })).toBe(0);
		expect(base.messages.at(-1)).not.toHaveProperty("cache_control");
	});

	it("parses Anthropic replies", () => {
		const parsed = ADAPTERS.anthropic.parse({
			content: [
				{ type: "text", text: "Hi" },
				{ type: "tool_use", id: "u", name: "list_files", input: {} },
			],
		});
		expect(parsed.text).toBe("Hi");
		expect(parsed.toolCalls).toEqual([
			{ id: "u", name: "list_files", args: {} },
		]);
	});

	it("builds Gemini function calls and drops empty schemas", () => {
		const { body, url } = ADAPTERS.gemini.request(base);
		expect(url).toBe("https://x/v1/models/m:generateContent");
		expect(body.contents[1].role).toBe("model");
		expect(body.contents[1].parts[1]).toEqual({
			functionCall: {
				name: "write_file",
				args: { path: "a.txt", content: "hi" },
			},
		});
		expect(body.contents[2].parts[0].functionResponse).toEqual({
			name: "write_file",
			response: { content: "Wrote a.txt" },
		});
		const declarations = body.tools[0].functionDeclarations;
		expect(declarations[1].parameters).toBeUndefined();
	});
});
