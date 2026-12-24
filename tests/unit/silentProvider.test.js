// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;

const relay = {
	id: "custom",
	name: "Relay",
	format: "openai",
	editableUrl: true,
};
vi.mock("ai/config", () => ({
	default: {
		value: { maxTokens: 4096, temperature: 0.2, systemPrompt: "Be brief." },
		activeProvider: () => relay,
		isReady: () => true,
		activeModel: () => "big-model",
		activeBaseUrl: () => "https://relay.example/v1",
		getKey: () => "dummy-key",
	},
}));
vi.mock("builtins/editorUtils", () => ({
	activeView: vi.fn(),
	copyText: vi.fn(),
	insertAtCursor: vi.fn(),
}));

const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");
const { default: testProvider } = await import("ai/testProvider");
const { default: Timeline } = await import("ai/timeline");
const { saveQuirks } = await import("ai/quirks");

const MINUTE = 60_000;
const ask = {
	system: "s",
	messages: [{ role: "user", content: "hi" }],
	tools: [],
};
let sent;

/** `answer(count, body)` gives a Response, or null to say nothing at all. */
function server(answer) {
	sent = [];
	vi.stubGlobal("fetch", (_url, { body, signal }) => {
		sent.push(JSON.parse(body));
		return new Promise((resolve, reject) => {
			const response = answer(sent.length, JSON.parse(body));
			if (response) return resolve(response);
			signal?.addEventListener("abort", () =>
				reject(new DOMException("Aborted", "AbortError")),
			);
			// What the phone's HTTP client does after its read limit.
			setTimeout(() => reject(new Error("timeout")), 10 * MINUTE);
		});
	});
}

function json(status, data, headers) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "content-type": "application/json", ...headers },
	});
}

const said = (content) => ({ choices: [{ message: { content } }] });

beforeEach(() => {
	vi.useFakeTimers();
	localStorage.clear();
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("a provider that takes the request and says nothing", () => {
	it("is asked once by the agent, not four times ten minutes", async () => {
		server(() => null);
		const failed = expect(complete(ask)).rejects.toThrow(
			/Relay took the request but did not answer.*"big-model"/,
		);
		await vi.advanceTimersByTimeAsync(41 * MINUTE);
		await failed;
		expect(sent).toHaveLength(1);
	});

	it("still tries again when the connection drops early", async () => {
		let drops = 2;
		vi.stubGlobal("fetch", async () => {
			if (drops--) throw new Error("Connection reset");
			return json(200, said("back"));
		});
		const reply = complete(ask);
		await vi.advanceTimersByTimeAsync(MINUTE);
		expect((await reply).text).toBe("back");
	});

	it("ends Test connection after a minute, and says why", async () => {
		server(() => null);
		const failed = expect(testProvider()).rejects.toThrow(/did not answer/);
		await vi.advanceTimersByTimeAsync(MINUTE + 1);
		await failed;
	});

	it("ends the tool part of the test too, and keeps the first result", async () => {
		server((count) => (count === 1 ? json(200, said("pong")) : null));
		const result = testProvider();
		await vi.advanceTimersByTimeAsync(MINUTE + 1);
		expect(await result).toMatchObject({
			reply: "pong",
			agent: "none",
			problem: expect.stringMatching(/did not answer/),
		});
	});
});

it("streams, so no gateway in front gives up waiting", async () => {
	server((_count, body) =>
		body.stream
			? new Response(
					'data: {"choices":[{"delta":{"content":"Long answer"}}]}\n\ndata: [DONE]\n\n',
					{ headers: { "content-type": "text/event-stream" } },
				)
			: new Response("<html>524: A timeout occurred</html>", {
					status: 524,
					headers: { "content-type": "text/html" },
				}),
	);
	expect((await complete(ask)).text).toBe("Long answer");
	expect((await complete(ask)).text).toBe("Long answer");
	expect(sent.map((body) => !!body.stream)).toEqual([true, true]);
});

it("streams again when a server that lost calls in streams is too slow without", async () => {
	saveQuirks("https://relay.example/v1", "big-model", { whole: true });
	server((_count, body) =>
		body.stream
			? json(200, said("In time"))
			: new Response("error code: 524", { status: 524 }),
	);
	expect((await complete(ask)).text).toBe("In time");
	expect((await complete(ask)).text).toBe("In time");
	expect(sent.map((body) => !!body.stream)).toEqual([false, true, true]);
});

it("does not repeat a gateway timeout for many minutes", async () => {
	const timeout = () => new Response("error code: 524", { status: 524 });
	sent = [];
	vi.stubGlobal("fetch", async (_url, { body }) => {
		sent.push(JSON.parse(body));
		await new Promise((resolve) => setTimeout(resolve, 125_000));
		return timeout();
	});
	const failed = expect(complete(ask)).rejects.toThrow(
		/Relay took the request but did not answer/,
	);
	await vi.advanceTimersByTimeAsync(20 * MINUTE);
	await failed;
	expect(sent.map((body) => !!body.stream)).toEqual([true]);
});

it("stops at once while a rate limit is waited for in Ask mode", async () => {
	server(() =>
		json(429, { error: { message: "slow" } }, { "retry-after": 20 }),
	);
	const controller = new AbortController();
	const stopped = expect(
		chat({ messages: ask.messages, signal: controller.signal }),
	).rejects.toMatchObject({ name: "AbortError" });
	await vi.advanceTimersByTimeAsync(1000);
	controller.abort();
	await stopped;
	expect(sent).toHaveLength(1);
});

it("counts the wait, says who is silent, and stops counting when it ends", async () => {
	const timeline = new Timeline();
	document.body.append(timeline.$el);
	timeline.showThinking("Relay");
	const line = () =>
		timeline.$el
			.querySelector(".ai-thinking")
			?.textContent.replace(/\s+/g, " ")
			.trim();
	expect(line()).toBe("Working");
	await vi.advanceTimersByTimeAsync(12_000);
	expect(line()).toBe("Waiting for Relay · 12 s");
	await vi.advanceTimersByTimeAsync(53_000);
	expect(line()).toMatch(
		/^Waiting for Relay · 1 min 5 s ?No answer from Relay yet/,
	);
	timeline.sayThinking("Writing index.html");
	expect(line()).toBe("Writing index.html · 1 min 5 s");
	timeline.notice("A note");
	expect(timeline.$el.lastElementChild.className).toBe("ai-thinking");
	timeline.hideThinking();
	expect(line()).toBeUndefined();
	// The scroll to the end takes one frame; nothing may go on after it.
	await vi.advanceTimersByTimeAsync(50);
	expect(vi.getTimerCount()).toBe(0);
});
