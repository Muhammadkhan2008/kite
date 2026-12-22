// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({
	provider: null,
	model: "m",
	base: "https://relay.example/v1",
	settings: { maxTokens: 4096, temperature: 0.2, systemPrompt: "Be brief." },
}));
vi.mock("ai/config", () => ({
	default: {
		get value() {
			return ai.settings;
		},
		activeProvider: () => ai.provider,
		isReady: () => true,
		activeModel: () => ai.model,
		activeBaseUrl: () => ai.base,
		getKey: () => "dummy-key",
	},
}));

const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");
const { describeTools } = await import("ai/formats/textTools");
const { default: planTool } = await import("agent/planTool");

const tools = [
	{
		name: "read_file",
		description: "Read a file",
		parameters: {
			type: "object",
			properties: { path: { type: "string", description: "Path" } },
			required: ["path"],
		},
	},
	{
		name: "get_editor_state",
		description: "What is open",
		parameters: { type: "object", properties: {} },
	},
];
const start = [{ role: "user", content: "Read a.txt" }];
const CALL = { path: "a.txt" };

/** Requests the fake provider got. */
let asked = [];

/** A provider that answers with `answer(body, path)`: [status, body]. */
function provider(answer) {
	asked = [];
	vi.stubGlobal("fetch", async (url, init) => {
		const body = JSON.parse(init.body);
		const path = new URL(url).pathname;
		asked.push({ path, body, headers: init.headers });
		const [status, reply, type = "application/json"] = answer(body, path);
		const text = typeof reply === "string" ? reply : JSON.stringify(reply);
		return new Response(text, { status, headers: { "content-type": type } });
	});
}

const refuse = (message, status = 400) => [status, { error: { message } }];
const said = (message, finish_reason = "stop") => [
	200,
	{ choices: [{ message, finish_reason }] },
];
const called = (extra = {}) =>
	said({
		content: null,
		tool_calls: [
			{
				id: "call_1",
				type: "function",
				function: { name: "read_file", arguments: JSON.stringify(CALL) },
			},
		],
		...extra,
	});
const ask = (messages = start) => complete({ system: "Sys", messages, tools });

/** The conversation after the first call was run. */
const after = (reply, content = "hello") => [
	...start,
	{ role: "assistant", ...reply, content: reply.text },
	{
		role: "tool",
		results: reply.toolCalls.map(({ id, name }) => ({ id, name, content })),
	},
];

beforeEach(() => {
	localStorage.clear();
	ai.provider = {
		id: "custom",
		name: "Custom",
		format: "openai",
		editableUrl: true,
	};
	ai.model = "m";
	ai.base = "https://relay.example/v1";
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("providers that want requests their own way", () => {
	it("sends newer GPT models max_completion_tokens and no temperature, and remembers", async () => {
		provider((body) => {
			if ("max_tokens" in body) {
				return refuse(
					"Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
				);
			}
			if ("temperature" in body) {
				return refuse(
					"Unsupported value: 'temperature' does not support 0.2 with this model. Only the default (1) value is supported.",
				);
			}
			return called();
		});
		expect((await ask()).toolCalls[0].args).toEqual(CALL);
		expect(asked).toHaveLength(3);
		expect(asked[2].body.max_completion_tokens).toBe(4096);
		await ask();
		expect(asked).toHaveLength(4);
	});

	it("keeps to the most output tokens a model allows", async () => {
		provider((body) =>
			body.max_tokens > 1024
				? refuse("`max_tokens` must be less than or equal to `1024`")
				: called(),
		);
		await ask();
		expect(asked.at(-1).body.max_tokens).toBe(1024);
	});

	it("asks a Codex server through the Responses API, also when it only streams", async () => {
		const event = (data) =>
			`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
		provider((body, path) => {
			if (path !== "/v1/responses")
				return [404, "404 page not found", "text/plain"];
			if (!body.stream) return refuse("Stream must be set to true");
			if ("max_output_tokens" in body) {
				return refuse("Unsupported parameter: max_output_tokens");
			}
			const item = {
				type: "function_call",
				id: "fc_1",
				call_id: "call_9",
				name: "read_file",
				arguments: JSON.stringify(CALL),
			};
			return [
				200,
				event({ type: "response.output_item.done", item }) +
					event({ type: "response.completed", response: { output: [] } }),
				"text/event-stream",
			];
		});
		const reply = await ask();
		expect(reply.toolCalls).toEqual([
			{ id: "call_9", name: "read_file", args: CALL },
		]);
		await ask(after(reply));
		const { input, instructions, store } = asked.at(-1).body;
		expect(instructions).toBe("Sys");
		expect(store).toBe(false);
		expect(input.slice(1)).toEqual([
			{
				type: "function_call",
				call_id: "call_9",
				name: "read_file",
				arguments: JSON.stringify(CALL),
			},
			{ type: "function_call_output", call_id: "call_9", output: "hello" },
		]);
	});

	it("asks a Claude server through the Messages API", async () => {
		ai.model = "claude-something";
		provider((body, path) => {
			if (path !== "/v1/messages") return refuse("not implemented", 500);
			return [
				200,
				{
					stop_reason: "tool_use",
					content: [
						{ type: "tool_use", id: "t1", name: "read_file", input: CALL },
					],
				},
			];
		});
		expect((await ask()).toolCalls[0].args).toEqual(CALL);
		expect(asked.at(-1).headers).toMatchObject({
			"x-api-key": "dummy-key",
			authorization: "Bearer dummy-key",
		});
	});

	it("leaves the cache marks out for a Claude server that refuses them", async () => {
		ai.provider = { ...ai.provider, format: "anthropic" };
		provider((body) =>
			JSON.stringify(body).includes("cache_control")
				? refuse(
						"messages.0.content.0.text.cache_control: Extra inputs are not permitted",
					)
				: [200, { content: [{ type: "text", text: "Hi" }] }],
		);
		expect((await ask()).text).toBe("Hi");
		expect(asked.at(-1).body).toMatchObject({ system: "Sys", messages: start });
		await ask();
		expect(asked).toHaveLength(3);
	});

	it("finds the API below /v1 when the typed address shows a web page", async () => {
		ai.base = "https://relay.example/api";
		provider((body, path) =>
			path === "/api/v1/chat/completions"
				? called()
				: [200, "<!doctype html><title>Relay</title>", "text/html"],
		);
		expect((await ask()).toolCalls).toHaveLength(1);
		expect(asked).toHaveLength(2);
	});

	it("reads an answer that comes as a stream although none was asked for", async () => {
		const chunk = (delta, finish_reason = null) =>
			`data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`;
		const part = (id, name, args) => ({
			tool_calls: [{ index: 0, id, function: { name, arguments: args } }],
		});
		provider(() => [
			200,
			chunk({ content: "Look" }) +
				chunk(part("a", "read_file", '{"path":')) +
				chunk(part(undefined, undefined, '"a.txt"}')) +
				chunk(part("b", "read_file", '{"path":"b.txt"}')) +
				chunk({}, "tool_calls") +
				"data: [DONE]\n\n",
			"text/event-stream",
		]);
		const reply = await ask();
		expect(reply.text).toBe("Look");
		expect(reply.toolCalls.map((call) => call.args.path)).toEqual([
			"a.txt",
			"b.txt",
		]);
	});

	it("gives Kimi and DeepSeek their thoughts back, and no other model", async () => {
		provider((body) => {
			const turn = body.messages.find((message) => message.tool_calls);
			if (turn && ai.model === "kimi" && !turn.reasoning_content) {
				return refuse(
					"thinking is enabled but reasoning_content is missing in assistant tool call message at index 2",
				);
			}
			return called({ reasoning_content: "I need the file" });
		});
		ai.model = "kimi";
		const reply = await ask();
		await ask(after(reply));
		expect(asked).toHaveLength(2);
		expect(asked[1].body.messages[2].reasoning_content).toBe("I need the file");
		ai.model = "other";
		await ask(after(reply));
		expect(asked[2].body.messages[2]).not.toHaveProperty("reasoning_content");
		// A conversation another model began has no thoughts to give back.
		ai.model = "kimi";
		await ask(after({ ...reply, source: "openai|gpt", carry: undefined }));
		expect(asked.at(-1).body.messages[2].reasoning_content).toBe(" ");
	});

	it("sends Gemini's signature back with its call", async () => {
		ai.provider = { id: "gemini", name: "Gemini", format: "gemini" };
		const parts = [
			{
				functionCall: { name: "read_file", args: CALL },
				thoughtSignature: "s",
			},
		];
		provider(() => [200, { candidates: [{ content: { parts } }] }]);
		const reply = await ask();
		await ask(after(reply));
		expect(asked[1].body.contents[1].parts).toEqual(parts);
	});

	it("puts the system text in the first message for models without one", async () => {
		provider((body) =>
			body.messages[0].role === "system"
				? refuse("Developer instruction is not enabled for models/gemma")
				: called(),
		);
		await ask();
		expect(asked[1].body.messages[0]).toEqual({
			role: "user",
			content: "Sys\n\nRead a.txt",
		});
	});

	it("goes on after a stopped task with models that want strict turns", async () => {
		// Gemma and others take one user message at a time; Mistral also wants
		// the assistant between a result and the user.
		provider(({ messages }) => {
			const roles = messages.map(({ role }) => role);
			for (let i = 1; i < roles.length; i++) {
				if (roles[i] === "user" && roles[i - 1] === "user") {
					return refuse("Conversation roles must alternate user/assistant");
				}
				if (roles[i] === "user" && roles[i - 1] === "tool") {
					return refuse("Unexpected role 'user' after role 'tool'");
				}
			}
			return said({ content: "Going on" });
		});
		const failed = [...start, { role: "user", content: "Try again" }];
		expect((await ask(failed)).text).toBe("Going on");
		expect(asked).toHaveLength(1);
		expect(asked[0].body.messages.at(-1).content).toBe(
			"Read a.txt\n\nTry again",
		);

		const call = { id: "call_1", name: "read_file", args: CALL };
		const stopped = [
			...after({ text: "", toolCalls: [call] }, "Not run: stopped"),
			{ role: "user", content: "Read b.txt instead" },
		];
		expect((await ask(stopped)).text).toBe("Going on");
	});

	it("uses the real reason OpenRouter hides behind 'Provider returned error'", async () => {
		ai.provider = { id: "openrouter", name: "OpenRouter", format: "openai" };
		provider((body) =>
			"temperature" in body
				? [
						400,
						{
							error: {
								message: "Provider returned error",
								code: 400,
								metadata: {
									raw: '{"error":{"message":"temperature is deprecated for this model"}}',
								},
							},
						},
					]
				: called(),
		);
		expect((await ask()).toolCalls).toHaveLength(1);
	});

	it("does not take an error inside a 200 for an empty answer", async () => {
		provider(() => [200, { error: { code: 402, message: "No credit" } }]);
		await expect(ask()).rejects.toThrow(/no credit left/);
	});

	it("gives a thinking model more room when it only thought", async () => {
		provider((body) =>
			body.max_tokens < 10000 ? said({ content: "" }, "length") : called(),
		);
		expect((await ask()).toolCalls).toHaveLength(1);
		expect(asked[1].body.max_tokens).toBe(16384);
	});
});

describe("models without tool calling", () => {
	const none = "No endpoints found that support tool use. Try disabling tools.";

	it("lets the agent work through text instead", async () => {
		provider((body) => {
			if (body.tools) return refuse(none, 404);
			if (body.messages.length > 2) return said({ content: "It says hello" });
			return said({
				content:
					'I will look.\n<tool_call>\n{"name": "read_file", "arguments": {"path": "a.txt"}}\n</tool_call>\n<tool_result name="read_file">made up</tool_result>',
			});
		});
		const reply = await ask();
		expect(reply.text).toBe("I will look.");
		expect(reply.toolCalls).toEqual([
			{ id: expect.any(String), name: "read_file", args: CALL },
		]);
		expect(asked[1].body.messages[0].content).toContain("- path (string)");
		expect((await ask(after(reply))).text).toBe("It says hello");
		const sent = asked.at(-1).body.messages;
		expect(sent.map((message) => message.role)).toEqual([
			"system",
			"user",
			"assistant",
			"user",
		]);
		expect(sent[3].content).toContain("hello");
		expect(asked).toHaveLength(3);
	});

	it("tells them what the entries of a list hold", () => {
		const text = describeTools([planTool]);
		expect(text).toContain(
			'steps (list of {"text": string, "status": todo|doing|done})',
		);
	});

	it("reads calls the way each family of models writes them", async () => {
		const ways = [
			'<tool_call>{"name":"read_file","arguments":{"path":"a.txt"}}',
			"<tool_call>\n<function=read_file>\n<parameter=path>\na.txt\n</parameter>\n</function>\n</tool_call>",
			'<|tool_calls_section_begin|><|tool_call_begin|>functions.read_file:0<|tool_call_argument_begin|>{"path":"a.txt"}<|tool_call_end|>',
			'[TOOL_CALLS] [{"name": "read_file", "arguments": {"path": "a.txt"}}]',
			'<|python_tag|>{"name": "read_file", "parameters": {"path": "a.txt"}}',
			'<｜tool▁calls▁begin｜><｜tool▁call▁begin｜>function<｜tool▁sep｜>read_file\n```json\n{"path":"a.txt"}\n```<｜tool▁call▁end｜>',
			'<invoke name="read_file"><parameter name="path">a.txt</parameter></invoke>',
		];
		for (const content of ways) {
			provider(() => said({ content }));
			const { toolCalls } = await ask();
			expect(toolCalls, content).toEqual([
				{ id: expect.any(String), name: "read_file", args: CALL },
			]);
		}
	});

	it("does not run JSON a model only shows, or tools that do not exist", async () => {
		for (const content of [
			'Use this: {"name": "read_file", "arguments": {"path": "a.txt"}}',
			'<tool_call>{"name":"format_disk","arguments":{}}</tool_call>',
		]) {
			provider(() => said({ content }));
			const reply = await ask();
			expect(reply.toolCalls).toEqual([]);
			expect(reply.text).toBe(content);
		}
	});

	it("repairs broken arguments, missing ids and odd names", async () => {
		const call = (name, args) => ({ function: { name, arguments: args } });
		provider(() =>
			said({
				content: null,
				tool_calls: [
					call("functions.read_file:0", '{"path":"a\nb.txt",}'),
					call("Read_File", '"{\\"path\\":\\"c.txt\\"}"'),
				],
			}),
		);
		const { toolCalls } = await ask();
		expect(toolCalls.map(({ name, args }) => [name, args.path])).toEqual([
			["read_file", "a\nb.txt"],
			["read_file", "c.txt"],
		]);
		expect(new Set(toolCalls.map(({ id }) => id)).size).toBe(2);
		expect(toolCalls[0].id).toMatch(/^[A-Za-z0-9]{9}$/);
	});

	it("reads the call Groq refused as malformed", async () => {
		provider(() => [
			400,
			{
				error: {
					code: "tool_use_failed",
					message: "Failed to call a function. See 'failed_generation'.",
					failed_generation:
						'<tool_call>{"name":"read_file","arguments":{"path":"a.txt"}}</tool_call>',
				},
			},
		]);
		expect((await ask()).toolCalls[0].args).toEqual(CALL);
		expect(asked).toHaveLength(1);
	});
});

describe("when a provider cannot be used", () => {
	it("says so when it only lets other apps in, and does not pretend to be one", async () => {
		provider(() =>
			refuse("unauthorized client detected, contact support", 403),
		);
		await expect(ask()).rejects.toThrow(/only lets certain apps in/);
		expect(asked).toHaveLength(1);
		expect(JSON.stringify(asked[0].headers)).not.toMatch(/claude|codex/i);
	});

	it("stops after trying each address once and names the first answer", async () => {
		provider(() => [404, "404 page not found", "text/plain"]);
		await expect(ask()).rejects.toThrow(
			/404: 404 page not found.*Endpoint URL/,
		);
		expect(asked.map(({ path }) => path)).toEqual([
			"/v1/chat/completions",
			"/v1/responses",
			"/v1/messages",
			"/chat/completions",
		]);
	});

	it("does not look elsewhere for a model that does not exist", async () => {
		provider(() => refuse("The model `m` does not exist", 404));
		await expect(ask()).rejects.toThrow(/does not exist/);
		expect(asked).toHaveLength(1);
	});

	it("never sends a key to another host", async () => {
		const hosts = new Set();
		vi.stubGlobal("fetch", async (url) => {
			hosts.add(new URL(url).host);
			return new Response("nothing here", { status: 404 });
		});
		await expect(ask()).rejects.toThrow();
		expect([...hosts]).toEqual(["relay.example"]);
	});
});

describe("the phone's own HTTP client", () => {
	afterEach(() => {
		delete globalThis.system;
	});

	it("carries provider requests, so CORS cannot block them", async () => {
		const blocked = vi.fn(async () => {
			throw new TypeError("Failed to fetch");
		});
		vi.stubGlobal("fetch", blocked);
		const native = vi.fn(async () => new Response(JSON.stringify(called()[1])));
		globalThis.system = { httpStream: native };
		expect((await ask()).toolCalls).toHaveLength(1);
		expect(blocked).not.toHaveBeenCalled();
		const [url, options] = native.mock.calls[0];
		expect(url).toBe("https://relay.example/v1/chat/completions");
		expect(options.headers["user-agent"]).toMatch(/^Kite/);
		expect(options.method).toBe("POST");
	});

	it("names the address that could not be reached", async () => {
		vi.useFakeTimers();
		globalThis.system = {
			httpStream: vi.fn(async () => {
				throw new Error('Unable to resolve host "relay.example"');
			}),
		};
		const reply = ask().catch((error) => error);
		await vi.advanceTimersByTimeAsync(20000);
		expect((await reply).message).toMatch(
			/could not reach Custom at relay\.example \(Unable to resolve host/,
		);
	});
});

describe("Ask mode", () => {
	it("learns the same way and streams from a Responses server", async () => {
		const event = (data) => `data: ${JSON.stringify(data)}\n\n`;
		provider((body, path) => {
			if (path !== "/v1/responses") return refuse("not implemented", 500);
			if ("temperature" in body)
				return refuse("Unknown parameter: temperature");
			return [
				200,
				event({ type: "response.output_text.delta", delta: "po" }) +
					event({ type: "response.output_text.delta", delta: "ng" }),
				"text/event-stream",
			];
		});
		const parts = [];
		const reply = await chat({
			messages: start,
			onToken: (t) => parts.push(t),
		});
		expect(reply).toBe("pong");
		expect(parts).toEqual(["po", "ng"]);
		expect(asked.at(-1).body.tools).toBe(undefined);
	});

	it("shows an error a provider sends inside the stream", async () => {
		provider(() => [
			200,
			'data: {"error":{"message":"upstream overloaded","code":503}}\n\n',
			"text/event-stream",
		]);
		await expect(chat({ messages: start })).rejects.toThrow(
			/503: upstream overloaded/,
		);
	});
});
