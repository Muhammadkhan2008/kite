import { beforeEach, describe, expect, it, vi } from "vitest";

const provider = { id: "custom", name: "Relay", format: "openai" };
vi.mock("ai/config", () => ({
	default: {
		value: { maxTokens: 4096, temperature: 0.2 },
		activeProvider: () => provider,
		isReady: () => true,
		activeModel: () => "m",
		activeBaseUrl: () => "https://relay.example/v1",
		getKey: () => "k",
	},
}));
vi.stubGlobal("localStorage", {
	items: {},
	getItem: (key) => localStorage.items[key] ?? null,
	setItem: (key, value) => {
		localStorage.items[key] = value;
	},
});

const { default: complete } = await import("agent/adapters");
const { default: draftWords } = await import("ai/draftWords");

const tools = [
	{
		name: "write_file",
		description: "write",
		parameters: {
			type: "object",
			properties: { path: { type: "string" }, content: { type: "string" } },
			required: ["path", "content"],
		},
	},
];
const ask = {
	system: "s",
	messages: [{ role: "user", content: "hi" }],
	tools,
};
let sent;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Answers with these events, one after the other. */
function streaming(events, { wait = 0, cut = false } = {}) {
	const encoder = new TextEncoder();
	const body = new ReadableStream({
		async start(controller) {
			for (const event of events) {
				controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n`));
				if (wait) await pause(wait);
			}
			if (cut) return controller.error(new Error("Connection reset"));
			controller.enqueue(encoder.encode("data: [DONE]\n"));
			controller.close();
		},
	});
	return new Response(body, {
		headers: { "content-type": "text/event-stream" },
	});
}

function server(...answers) {
	sent = [];
	vi.stubGlobal("fetch", async (_url, { body }) => {
		sent.push(JSON.parse(body));
		return answers[Math.min(sent.length, answers.length) - 1]();
	});
}

const text = (content) => ({ choices: [{ delta: { content } }] });
const end = (finish_reason) => ({ choices: [{ delta: {}, finish_reason }] });
const call = (part) => ({
	choices: [{ delta: { tool_calls: [{ index: 0, ...part }] } }],
});

beforeEach(() => {
	localStorage.items = {};
});

describe("the agent's answer while it arrives", () => {
	it("is shown word by word, then returned whole", async () => {
		server(() =>
			streaming([text("I "), text("will "), text("start."), end("stop")], {
				wait: 400,
			}),
		);
		const drafts = [];
		const reply = await complete({
			...ask,
			onDraft: (draft) => drafts.push(draft.text),
		});
		expect(sent[0].stream).toBe(true);
		expect(drafts.slice(0, 3)).toEqual(["I ", "I will ", "I will start."]);
		expect(reply).toMatchObject({ text: "I will start.", toolCalls: [] });
	});

	it("puts a tool call together and says which file is being written", async () => {
		const file = { path: "src/App.jsx", content: "a\nb\nc\nd" };
		const json = JSON.stringify(file);
		server(() =>
			streaming(
				[
					call({ id: "1", function: { name: "write_file", arguments: "" } }),
					call({ function: { arguments: json.slice(0, 40) } }),
					call({ function: { arguments: json.slice(40) } }),
					end("tool_calls"),
				],
				{ wait: 400 },
			),
		);
		const words = [];
		const reply = await complete({
			...ask,
			onDraft: (draft) => words.push(draftWords(draft)),
		});
		expect(words[0]).toBe("Writing a file");
		expect(words).toContain("Writing App.jsx · 3 lines");
		expect(reply.toolCalls).toEqual([
			expect.objectContaining({ name: "write_file", args: file }),
		]);
	});

	it("keeps the thoughts apart from the answer", async () => {
		const think = (reasoning) => ({ choices: [{ delta: { reasoning } }] });
		server(() =>
			streaming([think("Hm, "), think("a page."), text("Done"), end("stop")]),
		);
		const reply = await complete(ask);
		expect(reply).toMatchObject({ text: "Done", thought: "Hm, a page." });
	});

	it("asks again without a stream when the relay lost the call in it", async () => {
		const file = { path: "a.txt", content: "x" };
		server(
			() =>
				streaming([
					call({ id: "1", function: { name: "write_file" } }),
					end("tool_calls"),
				]),
			() =>
				Response.json({
					choices: [
						{
							message: {
								tool_calls: [
									{
										id: "1",
										function: {
											name: "write_file",
											arguments: JSON.stringify(file),
										},
									},
								],
							},
							finish_reason: "tool_calls",
						},
					],
				}),
		);
		expect((await complete(ask)).toolCalls[0].args).toEqual(file);
		expect((await complete(ask)).toolCalls[0].args).toEqual(file);
		expect(sent.map((body) => !!body.stream)).toEqual([true, false, false]);
	});

	it("learns from a server that cannot stream", async () => {
		server(
			() =>
				Response.json(
					{ error: { message: "Streaming is not supported for this model" } },
					{ status: 400 },
				),
			() => Response.json({ choices: [{ message: { content: "Hello" } }] }),
		);
		expect((await complete(ask)).text).toBe("Hello");
		expect(sent.map((body) => !!body.stream)).toEqual([true, false]);
	});

	it("starts over when the connection breaks in the middle", async () => {
		vi.spyOn(globalThis, "setTimeout").mockImplementation((run) => {
			queueMicrotask(run);
			return 0;
		});
		server(
			() => streaming([text("Half")], { cut: true }),
			() => streaming([text("All of it"), end("stop")]),
		);
		const onRetry = vi.fn();
		expect((await complete({ ...ask, onRetry })).text).toBe("All of it");
		expect(onRetry).toHaveBeenCalledWith(1, "connection lost");
		vi.restoreAllMocks();
	});
});
