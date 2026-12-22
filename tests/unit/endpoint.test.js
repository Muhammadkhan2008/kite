import tidyEndpoint, { routes } from "ai/endpoint";
import { describe, expect, it } from "vitest";

describe("endpoint address", () => {
	it("understands what people paste from a provider's docs", () => {
		const same = {
			"https://relay.example": "https://relay.example/v1",
			"relay.example/": "https://relay.example/v1",
			" https://relay.example/v1/ ": "https://relay.example/v1",
			"https://relay.example/v1/chat/completions": "https://relay.example/v1",
			"https://relay.example/v1/responses?x=1": "https://relay.example/v1",
			"https://api.host.example/openai/v1":
				"https://api.host.example/openai/v1",
			"https://host.example/api": "https://host.example/api",
			"192.168.1.5:11434": "http://192.168.1.5:11434/v1",
			"localhost:1234/v1": "http://localhost:1234/v1",
			"nas.local": "http://nas.local/v1",
			// Not on this network: the key must not travel unencrypted.
			"localhost.example.com": "https://localhost.example.com/v1",
			"10.example.com/v1": "https://10.example.com/v1",
			"nas.local.example.com": "https://nas.local.example.com/v1",
			"": "",
		};
		for (const [typed, expected] of Object.entries(same)) {
			expect(tidyEndpoint(typed), typed).toBe(expected);
		}
	});

	it("tries the likeliest API of a model first and none twice", () => {
		const kinds = (model) =>
			routes("https://a/v1", model).map(({ api, base }) => `${api} ${base}`);
		expect(kinds("gpt-x")).toEqual([
			"chat https://a/v1",
			"responses https://a/v1",
			"messages https://a/v1",
			"chat https://a",
		]);
		expect(kinds("claude-x")[1]).toBe("messages https://a/v1");
	});
});
