import { FORMATS } from "ai/formats";
import readUsage, { addUsage, usageText } from "ai/formats/usage";
import { learn } from "ai/quirks";
import { describe, expect, it } from "vitest";

/** What a provider's stream adds up to. */
const streamed = (format, ...events) =>
	readUsage(FORMATS[format].collect(events));

const ask = (providerId, quirks) =>
	FORMATS.openai.request({
		messages: [{ role: "user", content: "hi" }],
		tools: [],
		settings: { maxTokens: 100, temperature: 0 },
		stream: true,
		providerId,
		quirks,
	}).body;

describe("what an answer cost", () => {
	it("is read from OpenAI's last event, which holds no text", () => {
		const usage = {
			prompt_tokens: 900,
			completion_tokens: 40,
			prompt_tokens_details: { cached_tokens: 512 },
		};
		const events = [
			{ choices: [{ delta: { content: "Hi" } }], usage: null },
			{ choices: [], usage },
		];
		const all = { read: 900, cached: 512, written: 40 };
		expect(streamed("openai", ...events)).toEqual(all);
		expect(FORMATS.openai.collect(events).choices[0].message.content).toBe(
			"Hi",
		);
	});

	it("is read from the places where Groq and DeepSeek put it", () => {
		const groq = { usage: { prompt_tokens: 7, completion_tokens: 3 } };
		expect(streamed("openai", { choices: [], x_groq: groq })).toEqual({
			read: 7,
			cached: 0,
			written: 3,
		});
		const usage = {
			prompt_tokens: 90,
			completion_tokens: 4,
			prompt_cache_hit_tokens: 64,
		};
		expect(readUsage({ usage }).cached).toBe(64);
	});

	it("adds up what Claude read, from its cache too", () => {
		const start = {
			input_tokens: 20,
			cache_read_input_tokens: 3000,
			cache_creation_input_tokens: 500,
			output_tokens: 1,
		};
		expect(
			streamed(
				"anthropic",
				{ type: "message_start", message: { usage: start } },
				{
					type: "message_delta",
					delta: { stop_reason: "end_turn" },
					usage: { input_tokens: 0, output_tokens: 250 },
				},
			),
		).toEqual({ read: 3520, cached: 3000, written: 250 });
	});

	it("counts Gemini's thoughts as written, and knows the Responses API", () => {
		const usageMetadata = {
			promptTokenCount: 100,
			candidatesTokenCount: 10,
			thoughtsTokenCount: 30,
		};
		expect(streamed("gemini", { usageMetadata }, {})).toEqual({
			read: 100,
			cached: 0,
			written: 40,
		});
		const usage = {
			input_tokens: 11,
			input_tokens_details: { cached_tokens: 5 },
			output_tokens: 6,
		};
		expect(
			streamed("responses", {
				type: "response.completed",
				response: { usage, output: [{ type: "message", content: [] }] },
			}),
		).toEqual({ read: 11, cached: 5, written: 6 });
	});

	it("is not made up when the provider does not say", () => {
		expect(streamed("openai", { choices: [] })).toBeNull();
		expect(streamed("anthropic", { type: "message_stop" })).toBeNull();
		expect(streamed("gemini", {})).toBeNull();
		expect(readUsage({ usage: {} })).toBeNull();
	});
});

it("asks for the count only where that is known to work", () => {
	const wish = { include_usage: true };
	expect(ask("openai").stream_options).toEqual(wish);
	expect(ask("custom")).not.toHaveProperty("stream_options");
	const quirks = learn(
		{ status: 400, message: "Unknown parameter: 'stream_options'" },
		{},
		{ base: "", model: "m", format: "openai" },
	);
	expect(quirks).toEqual({ noCount: true });
	expect(ask("openai", quirks)).not.toHaveProperty("stream_options");
	expect(ask("openai", quirks).stream).toBe(true);
});

it("says it in few words", () => {
	const one = { read: 960, cached: 0, written: 45 };
	expect(usageText(one)).toBe("960 tokens read, 45 written");
	const all = addUsage(one, { read: 47_040, cached: 39_000, written: 1055 });
	expect(usageText(all)).toBe(
		"48k tokens read (39k from the cache), 1.1k written",
	);
	expect(usageText({ read: 1_250_000, cached: 0, written: 999_700 })).toBe(
		"1.3M tokens read, 1M written",
	);
});
