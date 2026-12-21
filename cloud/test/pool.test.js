import { describe, expect, it } from "vitest";
import { parseModels } from "../src/admin.js";
import createApp from "../src/app.js";
import memoryStore from "../src/memoryStore.js";
import secretBox from "../src/secretBox.js";
import { keys, token } from "./jwt.js";

const FAPI = "kite-test.clerk.accounts.dev";
const ORIGIN = "https://kite-cloud.example";
const SECRET = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const ENV = {
	CLERK_PUBLISHABLE_KEY: `pk_test_${btoa(`${FAPI}$`)}`,
	PUBLIC_URL: ORIGIN,
	PROVIDER_KEY_SECRET: SECRET,
	ADMIN_USER_IDS: "user_owner",
	DAILY_REQUESTS: "100",
};

/**
 * A Kite Cloud with providers whose answers the test decides:
 * behaviour[providerHost] = (body) => Response
 */
async function setup(behaviour = {}) {
	const { pair, jwk } = await keys();
	const sent = [];
	let clock = Date.UTC(2026, 11, 21, 12);
	const fetch = async (url, init = {}) => {
		if (url === `https://${FAPI}/.well-known/jwks.json`) {
			return new Response(JSON.stringify({ keys: [jwk] }));
		}
		const host = new URL(url).host;
		const body = JSON.parse(init.body);
		sent.push({ host, model: body.model, auth: init.headers.Authorization });
		const answer = behaviour[host] || (() => reply(host));
		return answer(body);
	};
	const store = memoryStore();
	const app = createApp({ store, env: ENV, fetch, now: () => clock });
	const call = async (method, path, body, auth) => {
		const response = await app(
			new Request(`${ORIGIN}${path}`, {
				method,
				headers: {
					"Content-Type": "application/json",
					...(auth ? { Authorization: `Bearer ${auth}` } : {}),
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);
		return { status: response.status, data: await response.json().catch(() => null) };
	};
	const seconds = () => Math.floor(clock / 1000);
	const clerkToken = (sub) =>
		token(pair, { iss: `https://${FAPI}`, sub, azp: ORIGIN, exp: seconds() + 60 });
	const owner = await clerkToken("user_owner");

	async function addProvider(fields) {
		const result = await call(
			"POST",
			"/v1/admin/providers",
			{ rpm: 0, concurrency: 0, dailyTokens: 0, priority: 100, ...fields },
			owner,
		);
		expect(result.status).toBe(200);
		return result.data.provider;
	}

	async function user(sub = "user_1") {
		const start = (await call("POST", "/v1/auth/device")).data;
		await call("POST", "/v1/auth/approve", { userCode: start.userCode }, await clerkToken(sub));
		return (await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode })).data.token;
	}

	const tick = (ms) => {
		clock += ms;
	};
	return { call, store, sent, owner, clerkToken, addProvider, user, tick };
}

function reply(host, tokens = 10) {
	return new Response(
		JSON.stringify({
			choices: [{ message: { role: "assistant", content: `from ${host}` }, finish_reason: "stop" }],
			usage: { prompt_tokens: tokens, completion_tokens: tokens },
		}),
		{ status: 200 },
	);
}

const ask = (model) => ({ model, messages: [{ role: "user", content: "hi" }] });

describe("Kite Cloud provider pool", () => {
	it("lets only the owner manage providers, and never sends keys back", async () => {
		const { call, store, clerkToken, owner } = await setup();
		const stranger = await call("GET", "/v1/admin/providers", null, await clerkToken("user_x"));
		expect(stranger.status).toBe(403);
		expect(stranger.data.error.message).toContain("user_x");

		const saved = await call(
			"POST",
			"/v1/admin/providers",
			{ name: "A", baseUrl: "https://a.example/v1", key: "sk-secret-1234", models: "fast" },
			owner,
		);
		expect(saved.status).toBe(200);
		expect(JSON.stringify(saved.data)).not.toContain("sk-secret");
		expect(saved.data.provider.keyHint).toBe("1234");

		const [stored] = await store.listProviders();
		expect(stored.keyEnc).not.toContain("sk-secret");
		expect(await secretBox(SECRET).open(stored.keyEnc)).toBe("sk-secret-1234");

		const listed = await call("GET", "/v1/admin/providers", null, owner);
		expect(JSON.stringify(listed.data)).not.toContain("sk-secret");
		expect(listed.data.providers[0].models).toEqual([{ id: "fast", upstream: "fast" }]);

		const noKey = await call(
			"POST",
			"/v1/admin/providers",
			{ name: "B", baseUrl: "https://b.example/v1", models: "x" },
			owner,
		);
		expect(noKey.status).toBe(400);
		const http = await call(
			"POST",
			"/v1/admin/providers",
			{ name: "C", baseUrl: "http://c.example/v1", key: "k", models: "x" },
			owner,
		);
		expect(http.status).toBe(400);
	});

	it("shows every model to users and sends the provider's own model id", async () => {
		const { call, sent, addProvider, user } = await setup();
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "ka", models: "kimi = moonshotai/kimi-k2\nfast" });
		await addProvider({ name: "B", baseUrl: "https://b.example/v1", key: "kb", models: "glm", priority: 200 });
		const status = await call("GET", "/v1/status");
		expect(status.data.ok).toBe(true);
		expect(status.data.models.map((model) => model.id)).toEqual(["kimi", "fast", "glm"]);

		const session = await user();
		const answer = await call("POST", "/v1/chat/completions", ask("kimi"), session);
		expect(answer.status).toBe(200);
		expect(answer.data.model).toBe("kimi");
		expect(sent.at(-1)).toEqual({ host: "a.example", model: "moonshotai/kimi-k2", auth: "Bearer ka" });

		const unknown = await call("POST", "/v1/chat/completions", ask("nope"), session);
		expect(unknown.status).toBe(400);
		expect(unknown.data.error.message).toContain("kimi, fast, glm");
	});

	it("moves on to the next key when one is rate limited, refused or down", async () => {
		const limited = () => new Response("{}", { status: 429, headers: { "retry-after": "30" } });
		const refused = () => new Response('{"error":{"message":"bad key"}}', { status: 401 });
		const down = () => new Response("oops", { status: 502 });
		const { call, sent, addProvider, user, owner } = await setup({
			"a.example": limited,
			"b.example": refused,
			"c.example": down,
		});
		for (const [name, priority] of [["a", 1], ["b", 2], ["c", 3], ["d", 4]]) {
			await addProvider({ name, baseUrl: `https://${name}.example/v1`, key: `k${name}`, models: "m", priority });
		}
		const session = await user();
		const answer = await call("POST", "/v1/chat/completions", ask("m"), session);
		expect(answer.status).toBe(200);
		expect(answer.data.choices[0].message.content).toBe("from d.example");
		expect(sent.map((item) => item.host)).toEqual(["a.example", "b.example", "c.example", "d.example"]);

		// Paused keys are not tried again for a while.
		await call("POST", "/v1/chat/completions", ask("m"), session);
		expect(sent.slice(4).map((item) => item.host)).toEqual(["d.example"]);

		const health = (await call("GET", "/v1/admin/providers", null, owner)).data.providers;
		expect(health.find((p) => p.name === "a").health.reason).toBe("busy");
		expect(health.find((p) => p.name === "b").health.reason).toBe("key refused");
		expect(health.find((p) => p.name === "d").today.requests).toBe(2);
	});

	it("keeps each key inside its requests per minute and tokens per day", async () => {
		const { call, sent, addProvider, user, tick } = await setup();
		await addProvider({ name: "a", baseUrl: "https://a.example/v1", key: "ka", models: "m", rpm: 2, priority: 1 });
		await addProvider({ name: "b", baseUrl: "https://b.example/v1", key: "kb", models: "m", dailyTokens: 40, priority: 2 });
		const session = await user();
		for (let i = 0; i < 4; i++) await call("POST", "/v1/chat/completions", ask("m"), session);
		expect(sent.map((item) => item.host)).toEqual(["a.example", "a.example", "b.example", "b.example"]);

		// b has used its 40 tokens today and a is still full this minute.
		const busy = await call("POST", "/v1/chat/completions", ask("m"), session);
		expect(busy.status).toBe(503);
		expect(busy.data.error.message).toContain("busy");

		tick(61 * 1000);
		const later = await call("POST", "/v1/chat/completions", ask("m"), session);
		expect(later.status).toBe(200);
		expect(sent.at(-1).host).toBe("a.example");
	});

	it("passes a real request error to the user instead of trying other keys", async () => {
		const tooLong = () =>
			new Response('{"error":{"message":"context too long"}}', { status: 400 });
		const { call, sent, addProvider, user } = await setup({ "a.example": tooLong });
		await addProvider({ name: "a", baseUrl: "https://a.example/v1", key: "ka", models: "m", priority: 1 });
		await addProvider({ name: "b", baseUrl: "https://b.example/v1", key: "kb", models: "m", priority: 2 });
		const answer = await call("POST", "/v1/chat/completions", ask("m"), await user());
		expect(answer.status).toBe(400);
		expect(answer.data.error.message).toBe("context too long");
		expect(sent).toHaveLength(1);
	});

	it("tests, turns off and deletes a provider from the admin API", async () => {
		const { call, addProvider, owner } = await setup();
		const provider = await addProvider({ name: "a", baseUrl: "https://a.example/v1", key: "ka", models: "m" });
		const test = await call("POST", `/v1/admin/providers/${provider.id}/test`, {}, owner);
		expect(test.data).toMatchObject({ ok: true, model: "m", reply: "from a.example" });

		await call("POST", "/v1/admin/providers", { ...provider, enabled: false }, owner);
		expect((await call("GET", "/v1/status")).data.models).toEqual([]);

		await call("DELETE", `/v1/admin/providers/${provider.id}`, null, owner);
		expect((await call("GET", "/v1/admin/providers", null, owner)).data.providers).toEqual([]);
	});

	it("reads model lists written by hand", () => {
		expect(parseModels("a\nb = org/b-1, a\n bad name \n")).toEqual([
			{ id: "a", upstream: "a" },
			{ id: "b", upstream: "org/b-1" },
		]);
	});
});
