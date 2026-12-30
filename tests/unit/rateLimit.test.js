// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("ai/config", () => ({
	default: {
		value: { maxTokens: 4096, temperature: 0.2, systemPrompt: "" },
		activeProvider: () => ({
			id: "own",
			name: "Custom (OpenAI-compatible)",
			format: "openai",
			editableUrl: true,
			needsUrl: true,
		}),
		providerName: () => "Relay",
		isReady: () => true,
		activeModel: () => "m",
		activeBaseUrl: () => "https://relay.example/v1",
		getKey: () => "dummy-key",
	},
}));

const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");

const messages = [{ role: "user", content: "Hi" }];
const LIMITED = {
	error: {
		message: "Upstream rate limit exceeded, please retry later",
		type: "rate_limit_error",
		param: "",
		code: null,
	},
};
/** As a relay sent it: HTTP 200, a stream, and an error without "data:". */
const BARE = `: PING\n\n: PING\n\n${JSON.stringify(LIMITED)}`;
let sent;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("goes on by itself when a busy provider has room again", async () => {
	provider(stream(BARE), json(429, LIMITED), said("Done"));
	const { reply, notes, seconds } = await agent();
	expect(reply.text).toBe("Done");
	expect(notes).toEqual(["rate limit", "rate limit"]);
	expect(seconds).toBeGreaterThanOrEqual(15);
});

it("says that it is the rate limit when the provider stays busy", async () => {
	provider(stream(BARE));
	const { error } = await agent();
	expect(error.message).toMatch(
		/^Relay rate limit reached\..*Upstream rate limit exceeded/,
	);
	expect(sent).toBe(4);
});

it("says whose credit is used up, and why in the provider's own words", async () => {
	const message = "This model needs a paid plan.";
	provider(json(402, { error: { message } }));
	const { error } = await agent();
	expect(error.message).toMatch(/^Relay has no credit left/);
	expect(error.message).toContain(message);
});

it("says so in Ask mode too, where the answer looked empty", async () => {
	provider(stream(BARE));
	await expect(chat({ messages })).rejects.toThrow(/rate limit reached/);
});

it.each([
	["You exceeded your current quota, please check your plan and billing"],
	["Rate limit exceeded: free-models-per-day. Add 10 credits to unlock more"],
	["Rate limit reached. Please try again in 12m30s"],
])("does not wait for what a minute does not change: %s", async (message) => {
	provider(json(429, { error: { message } }));
	const { error } = await agent();
	expect(error.message).toContain(message);
	expect(sent).toBe(1);
});

it("waits as long as the provider says", async () => {
	provider(
		json(429, { error: { message: "Please try again in 6.2s." } }),
		said("Done"),
	);
	const { reply, seconds } = await agent();
	expect(reply.text).toBe("Done");
	expect(seconds).toBe(7);
});

it.each([
	[
		"Groq",
		"Rate limit reached for model `m` on tokens per minute (TPM): Limit 8000, Used 7371, Requested 2889. Please try again in 16.95s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing",
		17,
	],
	[
		"Gemini",
		"You exceeded your current quota, please check your plan and billing details.\nPlease retry in 12.3s.",
		13,
	],
	[
		"a gateway",
		"All models rate-limited after 1 attempt. Soonest cooldown reset ~16s. Attempt trail: key1: daily_quota_exhausted.",
		16,
	],
])("waits the seconds %s names, though it also names the bill", async (_, message, wait) => {
	provider(json(429, { error: { message } }), said("Done"));
	const { reply, seconds } = await agent();
	expect(reply.text).toBe("Done");
	expect(seconds).toBe(wait);
});

it("believes the seconds in the words, not a header that is much longer", async () => {
	const limited = json(429, {
		error: { message: "All models rate-limited. Soonest cooldown reset ~16s." },
	});
	limited.init.headers["retry-after"] = "400";
	provider(limited, said("Done"));
	const { reply, seconds } = await agent();
	expect(reply.text).toBe("Done");
	expect(seconds).toBe(16);
});

it("waits out a limit per minute and says for how long", async () => {
	const message = "Rate limit reached. Please try again in 41.2s.";
	provider(json(429, { error: { message } }), said("Done"));
	const { reply, notes, seconds } = await agent();
	expect(reply.text).toBe("Done");
	expect(notes).toEqual(["rate limit, free again in 42 s"]);
	expect(seconds).toBe(42);
});

it("does not keep a question in Ask waiting that long", async () => {
	const message = "Rate limit reached. Please try again in 41.2s.";
	provider(json(429, { error: { message } }));
	await expect(chat({ messages })).rejects.toThrow(/rate limit reached/);
	expect(sent).toBe(1);
});

it("does not wait longer than a minute", async () => {
	const message = "All models rate-limited. Soonest cooldown reset ~78s.";
	provider(json(429, { error: { message } }));
	const { error } = await agent();
	expect(error.message).toContain(message);
	expect(sent).toBe(1);
});

/** One answer after the other; the last one stays. */
function provider(...answers) {
	sent = 0;
	vi.stubGlobal("fetch", async () => {
		const answer = answers[Math.min(sent++, answers.length - 1)];
		return new Response(answer.body, answer.init);
	});
}

function json(status, data) {
	const headers = { "content-type": "application/json" };
	return { body: JSON.stringify(data), init: { status, headers } };
}

function said(content) {
	return json(200, {
		choices: [{ message: { content }, finish_reason: "stop" }],
	});
}

function stream(body) {
	return { body, init: { headers: { "content-type": "text/event-stream" } } };
}

async function agent() {
	const notes = [];
	const began = Date.now();
	const ended = complete({
		system: "",
		messages,
		tools: [],
		onRetry: (_, reason) => notes.push(reason),
	}).then(
		(reply) => ({ reply }),
		(error) => ({ error }),
	);
	let result;
	ended.then((it) => {
		result = { ...it, notes, seconds: (Date.now() - began) / 1000 };
	});
	for (let i = 0; i < 200 && !result; i++) {
		await vi.advanceTimersByTimeAsync(1000);
	}
	return result;
}
