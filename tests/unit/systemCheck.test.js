// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const provider = {
	id: "custom",
	name: "Relay",
	format: "openai",
	editableUrl: true,
	needsUrl: true,
};
const now = { provider, model: "big-model" };
vi.mock("ai/config", () => ({
	default: {
		value: { maxTokens: 4096, temperature: 0.2, systemPrompt: "Be brief." },
		activeProvider: () => now.provider,
		isReady: () => true,
		activeModel: () => now.model,
		activeBaseUrl: () => "https://relay.example/v1",
		getKey: () => "dummy-key",
	},
}));

const { default: complete } = await import("agent/adapters");
const { default: dropsSystem, checkSystemOnce } = await import(
	"ai/systemCheck"
);
const { default: testProvider, describeTest } = await import("ai/testProvider");

/** Bodies of the requests, in order. */
let sent;

/** A server whose model reads only the messages `reads` lets through. */
function relay(reads, status = 200) {
	sent = [];
	vi.stubGlobal("fetch", async (_url, { body }) => {
		const { messages } = JSON.parse(body);
		sent.push(messages);
		const text = messages
			.filter(reads)
			.map(({ content }) => content)
			.join("\n");
		const name = /called "([\w-]+)"/.exec(text)?.[1] || "NONE";
		const answer = { choices: [{ message: { content: name } }] };
		return new Response(JSON.stringify(answer), {
			status,
			headers: { "content-type": "application/json" },
		});
	});
}

const all = () => true;
const deaf = ({ role }) => role !== "system";
const task = {
	system: "Use your tools.",
	messages: [{ role: "user", content: "Build a site" }],
	tools: [],
};
let count = 0;

beforeEach(() => {
	localStorage.clear();
	Object.assign(now, { provider, model: `model-${++count}` });
});
afterEach(() => vi.unstubAllGlobals());

describe("a provider that drops the system message", () => {
	it("is found out, and gets the rules in the first message", async () => {
		relay(deaf);
		expect(await dropsSystem()).toBe(true);
		expect(sent).toHaveLength(1);
		sent = [];
		await complete(task);
		expect(sent).toEqual([
			[{ role: "user", content: "Use your tools.\n\nBuild a site" }],
		]);
	});

	it("is told to the user by the connection test", async () => {
		relay(deaf);
		const result = await testProvider();
		expect(result.isDeaf).toBe(true);
		expect(describeTest(result)).toContain("rules do not reach");
	});
});

describe("a provider that reads it", () => {
	it("is asked one short question and keeps the system message", async () => {
		relay(all);
		expect(await dropsSystem()).toBe(false);
		expect(sent).toHaveLength(1);
		sent = [];
		await complete(task);
		expect(sent[0][0]).toEqual({ role: "system", content: "Use your tools." });
	});
});

describe("before the agent's first step", () => {
	it("a model is asked once", async () => {
		relay(all);
		await checkSystemOnce();
		await checkSystemOnce();
		expect(sent).toHaveLength(1);
	});

	it("a busy provider is asked once, without waiting for it", async () => {
		relay(all, 503);
		await checkSystemOnce();
		await checkSystemOnce();
		expect(sent).toHaveLength(1);
	});

	it("a stopped question is asked again the next time", async () => {
		relay(all);
		const stopped = new AbortController();
		stopped.abort();
		vi.stubGlobal("fetch", async () => {
			throw new DOMException("Aborted", "AbortError");
		});
		await checkSystemOnce(stopped.signal);
		relay(all);
		await checkSystemOnce();
		expect(sent).toHaveLength(1);
	});

	it("a well-known provider is not asked", async () => {
		relay(all);
		now.provider = { ...provider, id: "openai", needsUrl: false };
		await checkSystemOnce();
		expect(await dropsSystem()).toBe(false);
		expect(sent).toHaveLength(0);
	});
});
