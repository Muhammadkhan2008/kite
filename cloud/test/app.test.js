import { describe, expect, it } from "vitest";
import { fakeNetwork } from "../dev-server.js";
import createApp, { dayStart } from "../src/app.js";
import memoryStore from "../src/memoryStore.js";

const ENV = {
	MODEL: "m-1",
	PROVIDER_NAME: "Test AI",
	UPSTREAM_URL: "https://model.example/v1",
	UPSTREAM_KEY: "server-secret",
	GITHUB_CLIENT_ID: "client",
	DAILY_REQUESTS: "3",
	DAILY_TOKENS: "1000",
};

function setup({ model, env = {}, now } = {}) {
	const seen = [];
	const network = fakeNetwork(model);
	const fetch = async (url, init) => {
		seen.push({ url, init });
		return network(url, init);
	};
	const store = memoryStore();
	const app = createApp({ store, env: { ...ENV, ...env }, fetch, now });
	const call = (method, path, body, token) =>
		app(
			new Request(`https://cloud.example${path}`, {
				method,
				headers: {
					"Content-Type": "application/json",
					...(token ? { Authorization: `Bearer ${token}` } : {}),
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);
	return { call, seen, store };
}

async function signIn(call) {
	const start = await (await call("POST", "/v1/auth/device")).json();
	expect(start.userCode).toBe("KITE-1234");
	const first = await (
		await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode })
	).json();
	expect(first.pending).toBe(true);
	const done = await (
		await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode })
	).json();
	expect(done.user.login).toBe("kite-tester");
	return done.token;
}

const ask = (content = "hi", model = "m-1") => ({
	model,
	messages: [{ role: "user", content }],
	tools: [{ type: "function", function: { name: "write_file", parameters: {} } }],
});

describe("Kite Cloud", () => {
	it("signs in with GitHub and keeps only its own session token", async () => {
		const { call, seen } = setup();
		const token = await signIn(call);
		expect(token).toMatch(/^kc_/);
		const me = await (await call("GET", "/v1/me", null, token)).json();
		expect(me.user.login).toBe("kite-tester");
		expect(me.usage).toMatchObject({ requests: 0, limitRequests: 3 });
		expect(seen.some((item) => item.url.endsWith("/user"))).toBe(true);
	});

	it("refuses requests without a session", async () => {
		const { call } = setup();
		const response = await call("POST", "/v1/chat/completions", ask());
		expect(response.status).toBe(401);
		expect((await response.json()).error.code).toBe("kite_signed_out");
	});

	it("sends chat on with the server's key, never the user's", async () => {
		const { call, seen } = setup();
		const token = await signIn(call);
		const response = await call("POST", "/v1/chat/completions", ask("make a page"), token);
		expect(response.status).toBe(200);
		expect(response.headers.get("x-kite-usage")).toBe("1/3");
		expect(response.headers.get("x-kite-tokens")).toMatch(/^[1-9]\d*\/[1-9]\d*$/);
		const upstream = seen.find((item) => item.url.endsWith("/chat/completions"));
		expect(upstream.url).toBe("https://model.example/v1/chat/completions");
		expect(upstream.init.headers.Authorization).toBe("Bearer server-secret");
		const sent = JSON.parse(upstream.init.body);
		expect(sent.tools).toHaveLength(1);
		expect(sent.model).toBe("m-1");
	});

	it("never swaps the model silently", async () => {
		const { call } = setup();
		const token = await signIn(call);
		const response = await call("POST", "/v1/chat/completions", ask("x", "gpt-x"), token);
		expect(response.status).toBe(400);
		expect((await response.json()).error.code).toBe("kite_model");
	});

	it("stops at the daily limit, says when it resets, and counts usage", async () => {
		const now = () => Date.UTC(2026, 11, 21, 10);
		const { call } = setup({ now });
		const token = await signIn(call);
		for (let i = 0; i < 3; i++) {
			expect((await call("POST", "/v1/chat/completions", ask(), token)).status).toBe(200);
		}
		const blocked = await call("POST", "/v1/chat/completions", ask(), token);
		expect(blocked.status).toBe(429);
		const error = (await blocked.json()).error;
		expect(error.code).toBe("kite_quota");
		expect(error.resetAt).toBe("2026-12-22T00:00:00.000Z");
		const me = await (await call("GET", "/v1/me", null, token)).json();
		expect(me.usage).toMatchObject({ requests: 3, tokens: 180 });
		expect(me.recent).toHaveLength(3);
		expect(me.recent[0]).toEqual({ at: now(), model: "m-1", input: 50, output: 10, status: 200 });
	});

	it("also stops when the token budget is spent", async () => {
		const { call } = setup({ env: { DAILY_REQUESTS: "100", DAILY_TOKENS: "100" } });
		const token = await signIn(call);
		await call("POST", "/v1/chat/completions", ask(), token);
		await call("POST", "/v1/chat/completions", ask(), token);
		expect((await call("POST", "/v1/chat/completions", ask(), token)).status).toBe(429);
	});

	it("reports a provider outage as retryable and does not charge it", async () => {
		const outage = () => new Response("upstream down", { status: 503 });
		const { call } = setup({ model: outage });
		const token = await signIn(call);
		const response = await call("POST", "/v1/chat/completions", ask(), token);
		expect(response.status).toBe(503);
		const me = await (await call("GET", "/v1/me", null, token)).json();
		expect(me.usage.requests).toBe(0);
		expect(me.recent[0].status).toBe(503);
	});

	it("hides a broken server key from the user as a temporary outage", async () => {
		const rejected = () =>
			new Response(JSON.stringify({ error: { message: "bad key" } }), { status: 401 });
		const { call } = setup({ model: rejected });
		const token = await signIn(call);
		const response = await call("POST", "/v1/chat/completions", ask(), token);
		expect(response.status).toBe(503);
		expect(JSON.stringify(await response.json())).not.toMatch(/server-secret|bad key/);
	});

	it("signs out and deletes the account with its ledger", async () => {
		const { call, store } = setup();
		const token = await signIn(call);
		await call("POST", "/v1/chat/completions", ask(), token);
		const deleted = await call("DELETE", "/v1/me", null, token);
		expect((await deleted.json()).deleted).toBe(true);
		expect((await call("GET", "/v1/me", null, token)).status).toBe(401);
		expect(await store.usageSince("gh-1", 0)).toEqual({ requests: 0, tokens: 0 });
	});

	it("answers browser preflight requests", async () => {
		const { call } = setup();
		const response = await call("OPTIONS", "/v1/chat/completions");
		expect(response.status).toBe(204);
		expect(response.headers.get("access-control-allow-headers")).toMatch(/Authorization/);
	});

	it("starts each day at midnight UTC", () => {
		expect(new Date(dayStart(Date.UTC(2026, 0, 2, 23, 59))).toISOString()).toBe(
			"2026-01-02T00:00:00.000Z",
		);
	});
});
