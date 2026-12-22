import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	provider: { id: "openai", name: "OpenAI", format: "openai", needsKey: true },
	baseUrl: "https://api.openai.com/v1",
}));

vi.mock("ai/config", () => ({
	default: {
		value: { systemPrompt: "sys", temperature: 0.2, maxTokens: 100 },
		activeProvider: () => state.provider,
		activeModel: () => "test-model",
		activeBaseUrl: () => state.baseUrl,
		getKey: () => "sk-test",
		isReady: () => true,
	},
}));

const { default: chat } = await import("ai/client");

describe("ai client (BYOK)", () => {
	beforeEach(() => {
		globalThis.fetch = vi.fn();
	});

	it("streams OpenAI-compatible SSE deltas", async () => {
		state.provider = { id: "openai", name: "OpenAI", format: "openai" };
		state.baseUrl = "https://api.openai.com/v1";
		fetch.mockResolvedValue(
			sseResponse([
				{ choices: [{ delta: { content: "Hel" } }] },
				{ choices: [{ delta: { content: "lo" } }] },
				"[DONE]",
			]),
		);
		const tokens = [];
		const reply = await chat({
			messages: [{ role: "user", content: "hi" }],
			onToken: (chunk) => tokens.push(chunk),
		});
		expect(reply).toBe("Hello");
		expect(tokens).toEqual(["Hel", "lo"]);
		const [url, init] = fetch.mock.calls[0];
		expect(url).toBe("https://api.openai.com/v1/chat/completions");
		expect(init.headers.authorization).toBe("Bearer sk-test");
		const body = JSON.parse(init.body);
		expect(body.model).toBe("test-model");
		expect(body.messages[0]).toEqual({ role: "system", content: "sys" });
	});

	it("adds the project's rules to the system prompt", async () => {
		fetch.mockResolvedValue(
			sseResponse([{ choices: [{ delta: { content: "x" } }] }, "[DONE]"]),
		);
		const messages = [{ role: "user", content: "hi" }];
		await chat({ messages, rules: "Use tabs." });
		const { messages: sent } = JSON.parse(fetch.mock.calls[0][1].body);
		expect(sent[0]).toEqual({ role: "system", content: "sys\n\nUse tabs." });
	});

	it("uses the Anthropic messages API with browser access header", async () => {
		state.provider = { id: "anthropic", name: "Claude", format: "anthropic" };
		state.baseUrl = "https://api.anthropic.com/v1";
		fetch.mockResolvedValue(
			sseResponse([
				{ type: "message_start" },
				{ type: "content_block_delta", delta: { text: "Hi" } },
			]),
		);
		const reply = await chat({ messages: [{ role: "user", content: "x" }] });
		expect(reply).toBe("Hi");
		const [url, init] = fetch.mock.calls[0];
		expect(url).toBe("https://api.anthropic.com/v1/messages");
		expect(init.headers["x-api-key"]).toBe("sk-test");
		expect(init.headers["anthropic-dangerous-direct-browser-access"]).toBe(
			"true",
		);
		expect(JSON.parse(init.body).system).toBe("sys");
	});

	it("maps roles for Gemini", async () => {
		state.provider = { id: "gemini", name: "Gemini", format: "gemini" };
		state.baseUrl = "https://generativelanguage.googleapis.com/v1beta";
		fetch.mockResolvedValue(
			sseResponse([{ candidates: [{ content: { parts: [{ text: "ok" }] } }] }]),
		);
		await chat({
			messages: [
				{ role: "user", content: "a" },
				{ role: "assistant", content: "b" },
			],
		});
		const [url, init] = fetch.mock.calls[0];
		expect(url).toContain("/models/test-model:streamGenerateContent?alt=sse");
		expect(JSON.parse(init.body).contents.map((item) => item.role)).toEqual([
			"user",
			"model",
		]);
	});

	it("surfaces API error messages", async () => {
		state.provider = { id: "openai", name: "OpenAI", format: "openai" };
		fetch.mockResolvedValue(
			new Response(JSON.stringify({ error: { message: "Invalid key" } }), {
				status: 401,
			}),
		);
		await expect(chat({ messages: [] })).rejects.toThrow("401: Invalid key");
	});
});

function sseResponse(events) {
	const text = events
		.map(
			(event) =>
				`data: ${typeof event === "string" ? event : JSON.stringify(event)}\n\n`,
		)
		.join("");
	return new Response(text, { status: 200 });
}
