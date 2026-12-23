import http from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ base: "" }));
const provider = { id: "relay", name: "Relay", format: "openai" };
vi.mock("ai/config", () => ({
	default: {
		value: { maxTokens: 4096, temperature: 0.2 },
		activeProvider: () => provider,
		isReady: () => true,
		activeModel: () => "m",
		activeBaseUrl: () => ai.base,
		getKey: () => "secret-key",
	},
}));

const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");
const { serverModels } = await import("ai/models");
const { default: providerFetch } = await import("ai/providerFetch");

const ANSWER = { choices: [{ message: { content: "Hello" } }] };
const messages = [{ role: "user", content: "Hi" }];
let other;
let own;

beforeEach(async () => {
	// The phone's own HTTP client.
	globalThis.system = {
		httpStream: (url, { followRedirects = true, connectTimeout, ...init }) =>
			fetch(url, { ...init, redirect: followRedirects ? "follow" : "manual" }),
	};
	other = await listen((_request, response) => json(response, ANSWER));
	own = await listen((request, response) => {
		const move = (status, to) => {
			response.writeHead(status, { location: to });
			response.end();
		};
		if (request.url.startsWith("/away")) return move(302, `${other.url}/v1`);
		if (request.url.startsWith("/old")) {
			return move(301, request.url.replace("/old", "/new"));
		}
		if (request.url.startsWith("/round")) return move(307, request.url);
		return json(response, ANSWER);
	});
});

afterEach(() => {
	own.close();
	other.close();
	globalThis.system = undefined;
});

it("never gives the key to another server", async () => {
	ai.base = `${own.url}/away`;
	const moved = `moved to ${other.url}. Enter that address`;
	await expect(complete({ messages, tools: [], system: "" })).rejects.toThrow(
		moved,
	);
	// Trying again would not help.
	expect(own.requests).toHaveLength(1);
	await expect(chat({ messages })).rejects.toThrow(moved);
	await expect(serverModels(provider, ai.base, "secret-key")).rejects.toThrow(
		moved,
	);
	expect(other.requests).toEqual([]);
});

it("sends the same request again when the address moved on its server", async () => {
	ai.base = `${own.url}/old`;
	const { text } = await complete({ messages, tools: [], system: "" });
	expect(text).toBe("Hello");
	const [first, second] = own.requests;
	expect(second).toEqual({ ...first, url: "/new/chat/completions" });
	expect(second.method).toBe("POST");
	expect(second.key).toBe("Bearer secret-key");
	expect(second.body).toContain("Hi");
});

it("follows a server from http to https", async () => {
	const native = vi.fn(async (url) =>
		url.startsWith("https:")
			? new Response("ok")
			: new Response(null, {
					status: 308,
					headers: { location: "https://relay.example/v1" },
				}),
	);
	globalThis.system = { httpStream: native };
	const response = await providerFetch(provider, "http://relay.example/v1");
	expect(await response.text()).toBe("ok");
	await expect(
		providerFetch(provider, "http://www.relay.example/v1"),
	).rejects.toThrow("moved to https://relay.example");
});

it("does not go round for ever", async () => {
	const response = await providerFetch(provider, `${own.url}/round`);
	expect(response.status).toBe(307);
	expect(own.requests).toHaveLength(4);
});

async function listen(answer) {
	const requests = [];
	const server = http.createServer(async (request, response) => {
		let body = "";
		for await (const part of request) body += part;
		const { method, url, headers } = request;
		requests.push({ method, url, key: headers.authorization, body });
		answer(request, response);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const url = `http://127.0.0.1:${server.address().port}`;
	return { url, requests, close: () => server.close() };
}

function json(response, data) {
	response.writeHead(200, { "content-type": "application/json" });
	response.end(JSON.stringify(data));
}
