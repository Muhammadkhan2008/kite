// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({
	provider: null,
	settings: { maxTokens: 4096, temperature: 0.2, systemPrompt: "Be brief." },
}));
vi.mock("ai/config", () => ({
	default: {
		get value() {
			return ai.settings;
		},
		activeProvider: () => ai.provider,
		isReady: () => true,
		activeModel: () => "small",
		activeBaseUrl: () => "https://relay.example/v1",
		getKey: () => "dummy-key",
	},
}));

const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");
const { forgetQuirks } = await import("ai/quirks");

/** Four letters are one token for the fake provider. */
const tokensOf = (value) => Math.ceil(JSON.stringify(value).length / 4);
let asked = [];

/** A provider with a limit, that refuses in the words of `refusal`. */
function provider(limit, refusal, status = 400) {
	asked = [];
	vi.stubGlobal("fetch", async (_, init) => {
		const body = JSON.parse(init.body);
		const input = tokensOf(body.messages) + tokensOf(body.tools || []);
		const answer = body.max_tokens;
		asked.push({ body, input });
		const fits = input + answer <= limit;
		const reply = fits
			? { choices: [{ message: { content: "Done" }, finish_reason: "stop" }] }
			: { error: { message: refusal({ limit, input, answer }) } };
		return new Response(JSON.stringify(reply), {
			status: fits ? 200 : status,
			headers: { "content-type": "application/json" },
		});
	});
}

const openAi = ({ limit, input, answer }) =>
	`This model's maximum context length is ${limit} tokens. However, you requested ${input + answer} tokens (${input} in the messages, ${answer} in the completion). Please reduce the length of the messages or completion.`;
const groq = ({ limit, input, answer }) =>
	`Request too large for model \`small\` on tokens per minute (TPM): Limit ${limit}, Requested ${input + answer}, please reduce your message size and try again.`;
const llama = ({ limit, input }) =>
	`request (${input} tokens) exceeds the available context size (${limit} tokens), try increasing it`;
const claude = ({ limit, input }) =>
	`prompt is too long: ${input} tokens > ${limit} maximum`;

/** A long task: the request, then many steps with big files and outputs. */
function longTask(steps = 12) {
	const messages = [{ role: "user", content: "Build the shop" }];
	for (let i = 0; i < steps; i++) {
		messages.push(
			{
				role: "assistant",
				content: `Step ${i}`,
				toolCalls: [
					{
						id: `call_${i}`,
						name: "write_file",
						args: { path: `f${i}.js`, content: "x".repeat(4000) },
					},
				],
			},
			{
				role: "tool",
				results: [
					{
						id: `call_${i}`,
						name: "write_file",
						content: `out ${i} ${"y".repeat(3000)}`,
					},
				],
			},
		);
	}
	return messages;
}
const ask = (messages) => complete({ system: "Sys", messages, tools: [] });

beforeEach(() => {
	forgetQuirks();
	ai.provider = {
		id: "custom",
		name: "Custom",
		format: "openai",
		editableUrl: true,
	};
});
afterEach(() => vi.unstubAllGlobals());

describe("a conversation that is too long for the model", () => {
	it.each([
		["OpenAI, vLLM and OpenRouter", openAi, 400],
		["Groq", groq, 413],
		["llama.cpp", llama, 400],
		["Claude", claude, 400],
	])("is made shorter and goes on: %s", async (_, refusal, status) => {
		provider(8000, refusal, status);
		const messages = longTask();
		const copy = structuredClone(messages);
		const reply = await ask(messages);
		expect(reply.text).toBe("Done");
		expect(messages).toEqual(copy);

		const { messages: sent } = asked.at(-1).body;
		const text = JSON.stringify(sent);
		expect(text).toContain("Build the shop");
		expect(text).toContain("Step 11");
		// Every result still has its call, in the message before it.
		sent.forEach((message, index) => {
			if (message.role !== "tool") return;
			const calls = sent
				.slice(0, index)
				.flatMap(({ tool_calls = [] }) => tool_calls.map(({ id }) => id));
			expect(calls).toContain(message.tool_call_id);
		});
	});

	it("only asks for a shorter answer when that is enough", async () => {
		provider(5000, openAi);
		const messages = [{ role: "user", content: "w".repeat(8000) }];
		await ask(messages);
		expect(asked).toHaveLength(2);
		expect(asked[1].body.messages).toEqual(asked[0].body.messages);
		expect(asked[1].body.max_tokens).toBeLessThan(3000);
		expect(asked[1].body.max_tokens).toBeGreaterThan(1500);
	});

	it("fits the next steps from the start, now that the limit is known", async () => {
		provider(8000, openAi);
		await ask(longTask());
		const first = asked.length;
		await ask(longTask(13));
		expect(first).toBeGreaterThan(1);
		expect(asked.length - first).toBe(1);
	});

	it("keeps what the user asked last", async () => {
		provider(8000, openAi);
		const messages = [
			...longTask(4),
			{ role: "assistant", content: "Ready" },
			{ role: "user", content: "Now add a search field" },
			...longTask(12).slice(1),
		];
		await ask(messages);
		expect(JSON.stringify(asked.at(-1).body)).toContain("add a search field");
	});

	it("says what to do when it cannot be made short enough", async () => {
		provider(100, openAi);
		await expect(ask(longTask())).rejects.toThrow(/start a new chat/i);
		expect(asked.length).toBeLessThan(8);
	});

	it("works in Ask mode too", async () => {
		provider(6000, openAi);
		const messages = [];
		for (let i = 0; i < 6; i++) {
			messages.push(
				{ role: "user", content: `Question ${i} ${"q".repeat(6000)}` },
				{ role: "assistant", content: `Answer ${i} ${"a".repeat(1000)}` },
			);
		}
		messages.push({ role: "user", content: "The last question" });
		expect(await chat({ messages })).toBe("Done");
		expect(JSON.stringify(asked.at(-1).body)).toContain("The last question");
	});
});
