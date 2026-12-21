import { compactHistory, RepeatGuard } from "agent/context";
import { afterEach, describe, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({
	value: { maxTokens: 1000 },
	activeProvider: () => ({ id: "openai", name: "OpenAI", format: "openai" }),
	isReady: () => true,
	activeModel: () => "m",
	activeBaseUrl: () => "https://api.example",
	getKey: () => "k",
}));
vi.mock("ai/config", () => ({ default: config }));

const { default: complete } = await import("agent/adapters");

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

const ok = (text) =>
	new Response(
		JSON.stringify({
			choices: [{ message: { content: text }, finish_reason: "stop" }],
		}),
		{ status: 200 },
	);

describe("agent staying on track", () => {
	it("retries a 502 and a dropped connection before giving up", async () => {
		vi.useFakeTimers();
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(new Response("upstream failed", { status: 502 }))
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(ok("done"));
		vi.stubGlobal("fetch", fetch);
		const retries = [];
		const reply = complete({
			system: "",
			messages: [{ role: "user", content: "hi" }],
			tools: [],
			onRetry: (attempt, reason) => retries.push(reason),
		});
		await vi.advanceTimersByTimeAsync(20000);
		expect((await reply).text).toBe("done");
		expect(retries).toEqual(["502 from the provider", "connection lost"]);
	});

	it("retries when the body drops after 200 headers arrived", async () => {
		vi.useFakeTimers();
		const dropped = {
			ok: true,
			status: 200,
			text: () => Promise.reject(new TypeError("network error")),
		};
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(dropped)
			.mockResolvedValueOnce(ok("done"));
		vi.stubGlobal("fetch", fetch);
		const retries = [];
		const reply = complete({
			system: "",
			messages: [{ role: "user", content: "hi" }],
			tools: [],
			onRetry: (attempt, reason) => retries.push(reason),
		});
		await vi.advanceTimersByTimeAsync(20000);
		expect((await reply).text).toBe("done");
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(retries).toEqual(["connection lost"]);
	});

	it("retries a 200 whose body was cut off mid-JSON", async () => {
		vi.useFakeTimers();
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				new Response('{"choices":[{"mess', { status: 200 }),
			)
			.mockResolvedValueOnce(ok("done"));
		vi.stubGlobal("fetch", fetch);
		const retries = [];
		const reply = complete({
			system: "",
			messages: [{ role: "user", content: "hi" }],
			tools: [],
			onRetry: (attempt, reason) => retries.push(reason),
		});
		await vi.advanceTimersByTimeAsync(20000);
		expect((await reply).text).toBe("done");
		expect(retries).toEqual(["incomplete response"]);
	});

	it("does not retry a body read that was cancelled", async () => {
		const controller = new AbortController();
		const fetch = vi.fn().mockResolvedValue({
			ok: true,
			status: 200,
			text: () => {
				controller.abort();
				return Promise.reject(new DOMException("Aborted", "AbortError"));
			},
		});
		vi.stubGlobal("fetch", fetch);
		await expect(
			complete({
				system: "",
				messages: [],
				tools: [],
				signal: controller.signal,
			}),
		).rejects.toThrow(/Aborted/);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("does not retry a rejected key", async () => {
		const fetch = vi
			.fn()
			.mockResolvedValue(
				new Response('{"error":{"message":"bad key"}}', { status: 401 }),
			);
		vi.stubGlobal("fetch", fetch);
		await expect(
			complete({ system: "", messages: [], tools: [] }),
		).rejects.toThrow(/rejected the API key/);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("shortens old tool output but keeps recent steps whole", () => {
		const big = "x".repeat(5000);
		const messages = [];
		for (let i = 0; i < 8; i++) {
			messages.push({ role: "assistant", content: "", toolCalls: [] });
			messages.push({ role: "tool", results: [{ id: `${i}`, content: big }] });
		}
		const sent = compactHistory(messages, 6);
		const sizes = sent
			.filter((m) => m.role === "tool")
			.map((m) => m.results[0].content.length);
		expect(sizes.slice(0, 2).every((size) => size < 1100)).toBe(true);
		expect(sizes.slice(2).every((size) => size === 5000)).toBe(true);
		expect(messages[1].results[0].content).toHaveLength(5000);
	});

	it("tells the model to change course after the same failure twice", () => {
		const guard = new RepeatGuard();
		const call = { name: "run_command", args: { command: "npm test" } };
		expect(guard.check(call, { isError: true })).toBe("");
		expect(guard.check(call, { isError: true })).toMatch(/Do not repeat it/);
		expect(guard.check(call, { isError: false })).toBe("");
	});
});
