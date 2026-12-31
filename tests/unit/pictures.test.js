// @vitest-environment happy-dom
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({
	provider: null,
	model: "m",
	settings: { maxTokens: 4096, temperature: 0.2, systemPrompt: "" },
}));
vi.mock("ai/config", () => ({
	default: {
		get value() {
			return ai.settings;
		},
		activeProvider: () => ai.provider,
		isReady: () => true,
		activeModel: () => ai.model,
		activeBaseUrl: () => "https://relay.example/v1",
		getKey: () => "dummy-key",
	},
}));

const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");
const { fit } = await import("ai/contextLimit");
const { forgetQuirks, loadQuirks } = await import("ai/quirks");

const A = "data:image/jpeg;base64,AAAA";
const B = "data:image/png;base64,BBBB";
const withA = { role: "user", content: "Build this", images: [A] };
let asked = [];

/** A provider; `answer(body)` gives [status, body] of a refusal, or nothing. */
function provider(answer = () => null, format = "openai", cloud = false) {
	asked = [];
	ai.provider = { id: "x", name: "X", format, cloud, editableUrl: true };
	vi.stubGlobal("fetch", async (url, init) => {
		const body = JSON.parse(
			// Kite Cloud gets it packed.
			cloud ? gunzipSync(init.body).toString() : init.body,
		);
		asked.push(body);
		const [status, reply] = answer(body) || [200, GOOD[format]];
		return Response.json(reply, { status });
	});
}
const GOOD = {
	openai: { choices: [{ message: { content: "Done" } }] },
	responses: { output: [] },
	anthropic: { content: [{ type: "text", text: "Done" }] },
	gemini: { candidates: [{ content: { parts: [{ text: "Done" }] } }] },
};
const refusal = (status, message) => [status, { error: { message } }];
const run = (messages) => complete({ system: "", messages, tools: [] });

beforeEach(() => forgetQuirks());
afterEach(() => vi.unstubAllGlobals());

describe("a picture is sent the way each API wants it", () => {
	it("Chat Completions", async () => {
		provider();
		await run([withA]);
		expect(asked[0].messages[0].content).toEqual([
			{ type: "image_url", image_url: { url: A } },
			{ type: "text", text: "Build this" },
		]);
	});

	it("Claude", async () => {
		provider(undefined, "anthropic");
		await run([withA]);
		expect(asked[0].messages[0].content).toEqual([
			{
				type: "image",
				source: { type: "base64", media_type: "image/jpeg", data: "AAAA" },
			},
			{ type: "text", text: "Build this" },
		]);
	});

	it("Gemini", async () => {
		provider(undefined, "gemini");
		await run([withA]);
		expect(asked[0].contents[0].parts).toEqual([
			{ inlineData: { mimeType: "image/jpeg", data: "AAAA" } },
			{ text: "Build this" },
		]);
	});

	it("Responses", async () => {
		provider((body) =>
			body.messages
				? refusal(400, "This model is only supported in v1/responses")
				: [200, GOOD.responses],
		);
		await run([withA]).catch(() => {});
		expect(asked.at(-1).input[0].content).toEqual([
			{ type: "input_image", image_url: A },
			{ type: "input_text", text: "Build this" },
		]);
	});

	it("and in Ask", async () => {
		provider();
		await chat({ messages: [withA] });
		expect(asked[0].messages[0].content[0].image_url.url).toBe(A);
	});
});

describe("a conversation with pictures", () => {
	const answer = { role: "assistant", content: "Done" };

	it("sends only the newest again and says where the others were", async () => {
		provider();
		const newer = { role: "user", content: "Now this", images: [B] };
		await run([withA, answer, newer, answer, { role: "user", content: "Go" }]);
		const [first, , second] = asked[0].messages;
		expect(first.content).toContain("Build this\n\n[The user attached");
		expect(second.content[0].image_url.url).toBe(B);
		expect(withA.images).toEqual([A]);
	});

	it("keeps them when two messages of the user become one", async () => {
		provider();
		await run([withA, { role: "user", content: "In blue" }]);
		expect(asked[0].messages).toHaveLength(1);
		expect(asked[0].messages[0].content[0].image_url.url).toBe(A);
		expect(asked[0].messages[0].content[1].text).toBe("Build this\n\nIn blue");
	});

	it("does not count a picture's data as text", () => {
		const image = `data:image/jpeg;base64,${"A".repeat(400_000)}`;
		const long = [{ ...withA, images: [image] }, answer];
		const quirks = { context: 32_000 };
		const fitted = fit({ messages: long, fixed: "", maxTokens: 8000, quirks });
		expect(fitted.maxTokens).toBe(8000);
	});
});

describe("a model that cannot see pictures", () => {
	const seesNone = (message) => (body) =>
		JSON.stringify(body).includes("AAAA") ? refusal(400, message) : null;

	it.each([
		"Invalid content type. image_url is only supported by certain models.",
		"No endpoints found that support image input",
		"messages[0]: unknown variant `image_url`, expected `text`",
		"Image input is not enabled for this model",
		"'messages.0.content' : value must be a string",
		"This model does not support multimodal content",
	])("is told so and answers: %s", async (message) => {
		provider(seesNone(message));
		expect((await run([withA])).text).toBe("Done");
		expect(asked).toHaveLength(2);
		expect(asked[1].messages[0].content).toContain("cannot see pictures");
		// Known from now on: nothing is asked twice.
		await run([withA]);
		expect(asked).toHaveLength(3);
		expect(loadQuirks("https://relay.example/v1", "m").noPictures).toBe(true);
	});

	it("is remembered on Kite Cloud too", async () => {
		provider(
			seesNone("No endpoints found that support image input"),
			"openai",
			true,
		);
		await run([withA]);
		await run([withA]);
		expect(asked).toHaveLength(3);
	});

	it("is not assumed when only this picture is refused", async () => {
		provider(seesNone("image exceeds 5 MB maximum"));
		await expect(run([withA])).rejects.toThrow("5 MB");
		expect(loadQuirks("https://relay.example/v1", "m").noPictures).toBeFalsy();
	});
});
