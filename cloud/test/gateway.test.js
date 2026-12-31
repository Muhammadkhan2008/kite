import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import backends from "./backends.js";
import { pack } from "../src/packed.js";
import { ask, setup } from "./harness.js";

const HOST = "apidoct.example";
const CHAT_KEY = "apidoct-chat-key-0001";
const ADMIN_TOKEN = "admin-token-that-is-long-enough-0001";
const COPY_TOKEN = "backup-token-that-is-long-enough-001";
const ENV = {
	APIDOCT_URL: `https://${HOST}`,
	APIDOCT_KEY: CHAT_KEY,
	APIDOCT_ADMIN_TOKEN: ADMIN_TOKEN,
	APIDOCT_BACKUP_TOKEN: COPY_TOKEN,
};

describe("Kite Cloud on ApiDoct", () => {
	it("asks only ApiDoct, never a provider saved before", async () => {
		const { cloud, seen } = await start();
		await cloud.addProvider({ name: "Old", baseUrl: "https://old.example/v1", key: "ko", models: "fast" });
		const { data } = await cloud.call("GET", "/v1/status");
		expect(data).toMatchObject({ ok: true, model: "auto" });
		expect(data.provider).toContain("ApiDoct");

		const session = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask("auto"), session)).status).toBe(200);
		expect((await cloud.call("POST", "/v1/chat/completions", ask("fast"), session)).status).toBe(400);
		expect(cloud.sent.some(({ host }) => host === "old.example")).toBe(false);
		const chat = seen.find(({ path }) => path === "/v1/chat/completions");
		expect(chat.auth).toBe(`Bearer ${CHAT_KEY}`);
	});

	it("packs what it sends, so no firewall on the way reads the code in a chat", async () => {
		const bodies = [];
		const { cloud } = await start({}, (init) => bodies.push(init));
		const session = await cloud.user();
		const question = ask("auto");
		question.messages = [{ role: "user", content: "DROP TABLE orders; ../../etc/passwd · کیک" }];
		const { body, headers } = await pack(JSON.stringify(question));
		const response = await cloud.app(
			new Request("https://cloud.example/v1/chat/completions", {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}`, ...headers },
				body,
			}),
		);
		expect(response.status).toBe(200);
		const [sent] = bodies;
		expect(sent.headers["Content-Encoding"]).toBe("gzip");
		expect(Buffer.from(sent.body).includes("DROP TABLE")).toBe(false);
		expect(JSON.parse(gunzipSync(Buffer.from(sent.body))).messages.at(-1).content).toContain("کیک");
	});

	it("does not unpack without end", async () => {
		const { cloud } = await start();
		const session = await cloud.user();
		const { body, headers } = await pack(`{"messages":"${" ".repeat(20 * 1024 * 1024)}"}`);
		const response = await cloud.app(
			new Request("https://cloud.example/v1/chat/completions", {
				method: "POST",
				headers: { Authorization: `Bearer ${session}`, ...headers },
				body,
			}),
		);
		expect(response.status).toBe(400);
	});

	it("one text that a firewall stops does not stop the others", async () => {
		const { cloud } = await start({
			chat: ({ messages }) =>
				messages.at(-1).content === "bad"
					? new Response("<title>Blocked</title>", { status: 403, headers: { "Content-Type": "text/html" } })
					: answer("hi"),
		});
		const session = await cloud.user();
		const bad = await cloud.call("POST", "/v1/chat/completions", { ...ask("auto"), messages: [{ role: "user", content: "bad" }] }, session);
		expect(bad.status).toBe(400);
		expect(bad.data.error.message).toContain("firewall");
		expect((await cloud.call("POST", "/v1/chat/completions", ask("auto"), session)).status).toBe(200);
	});

	it("wakes a sleeping ApiDoct and asks again, once", async () => {
		let asleep = 3;
		const { cloud, seen } = await start({
			chat: () => (asleep > 0 ? starting() : answer("hi")),
			ping: () => (--asleep > 0 ? starting() : json({ ok: true })),
		});
		const session = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask("auto"), session)).status).toBe(200);
		expect(seen.filter(({ path }) => path === "/v1/chat/completions")).toHaveLength(2);
	});

	it("does not take the page in front of an ApiDoct that is down for a rate limit", async () => {
		let isDown = true;
		const { cloud } = await start({
			chat: () => (isDown ? justAMoment() : answer("hi")),
			ping: () => {
				isDown = false;
				return json({ ok: true });
			},
		});
		const session = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask("auto"), session)).status).toBe(200);
	});

	it("wakes ApiDoct when a user opens Kite, not for the host's health check", async () => {
		let pings = 0;
		const { cloud } = await start({ ping: () => json({ ok: ++pings }) });
		const session = await cloud.user();
		await cloud.call("GET", "/v1/status");
		expect(pings).toBe(0);
		await cloud.call("GET", "/v1/me", null, session);
		await cloud.call("GET", "/v1/me", null, session);
		expect(pings).toBe(1);
		cloud.tick(11 * 60 * 1000);
		await cloud.call("GET", "/v1/me", null, session);
		expect(pings).toBe(2);
	});

	it("gives up on an ApiDoct that never wakes", async () => {
		const { cloud } = await start({ chat: starting, ping: starting });
		const session = await cloud.user();
		const { status, data } = await cloud.call("POST", "/v1/chat/completions", ask("auto"), session);
		expect(status).toBe(503);
		expect(data.error.message).toContain("did not start. Try again in a few minutes");
	});

	it("does not make everyone wait because one request was refused", async () => {
		let isBusy = true;
		const { cloud } = await start({
			chat: () => (isBusy ? json({ error: { message: "All models exhausted" } }, 429) : answer("hi")),
		});
		const session = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask("auto"), session)).status).toBe(503);
		isBusy = false;
		expect((await cloud.call("POST", "/v1/chat/completions", ask("auto"), session)).status).toBe(200);
	});

	it("tells users what was refused, but not which keys were tried", async () => {
		const message = "Every provider rejected it. Attempt trail: groq/llama key 7 (Khan account 2). Last error: too long";
		const { cloud } = await start({ chat: () => json({ error: { message } }, 400) });
		const { data } = await cloud.call("POST", "/v1/chat/completions", ask("auto"), await cloud.user());
		expect(data.error.message).toBe("Every provider rejected it. Last error: too long");
	});

	it("shows the founder keys and models, and never a key or token", async () => {
		const { cloud } = await start();
		const { status, data } = await cloud.call("GET", "/v1/admin/gateway", null, cloud.owner);
		expect(status).toBe(200);
		expect(data.keys[0]).toMatchObject({ id: 7, platform: "groq", hint: "wxyz", limits: { rpm: 5 } });
		expect(data.models[0]).toMatchObject({ id: 3, name: "llama", enabled: true });
		expect(JSON.stringify(data)).not.toMatch(/gsk_|admin-token|chat-key/);
		expect((await cloud.call("GET", "/v1/admin/me", null, cloud.owner)).data.gateway).toBe(true);
	});

	it("sets limits, models and keys at ApiDoct, and writes them down without the key", async () => {
		const { cloud, seen } = await start();
		const change = (method, path, body) => cloud.call(method, `/v1/admin/gateway/${path}`, body, cloud.owner);
		await change("PATCH", "keys/7", { rpmLimit: "20", rpdLimit: "", tpdLimit: 0, isAdmin: true });
		await change("PATCH", "models/3", { enabled: false, rpmLimit: 0 });
		await change("PUT", "routing", { strategy: "fastest" });
		await change("POST", "keys", { platform: "groq", label: "New", key: "gsk_SECRET" });
		await change("PUT", "shown", { models: ["llama", "bad name!", "gemini-2.5-flash"] });
		const sent = seen.filter(({ method }) => !["GET", "POST"].includes(method) || method === "POST");
		expect(sent.map(({ method, path, body }) => [method, path, body])).toEqual([
			["PATCH", "/api/keys/7", { rpmLimit: 20, rpdLimit: null, tpdLimit: 0 }],
			["PATCH", "/api/models/3", { rpmLimit: null, enabled: false, fallbackEnabled: false }],
			["PUT", "/api/fallback/routing", { strategy: "fastest" }],
			["POST", "/api/keys", { platform: "groq", label: "New", key: "gsk_SECRET" }],
		]);
		expect(sent.every(({ auth }) => auth === `Bearer ${ADMIN_TOKEN}`)).toBe(true);
		const { data } = await cloud.call("GET", "/v1/status");
		expect(data.models.map(({ id }) => id)).toEqual(["llama", "gemini-2.5-flash"]);
		const log = await cloud.call("GET", "/v1/admin/audit", null, cloud.owner);
		expect(JSON.stringify(log.data)).toContain("gateway.key.add");
		expect(JSON.stringify(log.data)).not.toContain("SECRET");
	});

	it("tests one key with a real question", async () => {
		const answers = {
			"/api/health/check/7": { status: "healthy" },
			"/api/models/test": { success: false, error: "No credit left" },
		};
		const { cloud, seen } = await start({ api: (path) => json(answers[path]) });
		const { data } = await cloud.call("POST", "/v1/admin/gateway/keys/7/test", null, cloud.owner);
		expect(data).toEqual({ ok: false, status: "healthy", note: "Not working: No credit left" });
		expect(seen.at(-1).body).toEqual({ keyId: 7 });
	});

	it("adds a model of the provider only after it answered with this key", async () => {
		const model = { id: "gemini-new", name: "Gemini New", context: 1000, tools: true, pictures: true };
		let asked = { success: false, error: "404 no such model" };
		const offered = { models: [{ id: "gemini-new", name: "Gemini New", contextWindow: 1000, supportsTools: true, supportsVision: true, isFree: false, enabled: false }] };
		const { cloud, seen } = await start({
			api: (path) => {
				if (path === "/api/models/test") return json(asked);
				return path === "/api/keys/7/models" ? json(offered) : manage(path);
			},
		});
		const add = async () => (await cloud.call("POST", "/v1/admin/gateway/keys/7/models", { model }, cloud.owner)).data;
		const found = await cloud.call("GET", "/v1/admin/gateway/keys/7/models", null, cloud.owner);
		expect(found.data.models).toEqual([{ ...model, isFree: false, enabled: false }]);

		expect(await add()).toEqual({ ok: false, note: "Not added. Not working: 404 no such model" });
		expect(seen.some((call) => call.method === "POST" && call.path === "/api/keys/7/models")).toBe(false);

		asked = { success: true, modelId: "gemini-new", content: "OK", latencyMs: 5 };
		expect(await add()).toEqual({ ok: true, note: 'Added. Works: gemini-new replied "OK" (5 ms).' });
		expect(seen.at(-1)).toMatchObject({
			method: "POST",
			path: "/api/keys/7/models",
			body: { models: [{ id: "gemini-new", name: "Gemini New", contextWindow: 1000, supportsTools: true, supportsVision: true }] },
		});
		expect((await cloud.call("GET", "/v1/admin/audit", null, cloud.owner)).data.entries[0]).toMatchObject({ action: "gateway.model.add", target: "gemini-new" });
	});

	it("is closed for strangers, and support may only look", async () => {
		const { cloud, seen } = await start();
		const stranger = await cloud.clerkToken("user_x");
		expect((await cloud.call("GET", "/v1/admin/gateway", null, stranger)).status).toBe(403);
		expect((await cloud.call("GET", "/v1/admin/gateway")).status).toBe(401);
		await cloud.call("POST", "/v1/admin/team", { userId: "user_helper00001", role: "support", name: "Help" }, cloud.owner);
		const support = await cloud.clerkToken("user_helper00001");
		expect((await cloud.call("GET", "/v1/admin/gateway", null, support)).status).toBe(200);
		const before = seen.length;
		expect((await cloud.call("DELETE", "/v1/admin/gateway/keys/7", null, support)).status).toBe(403);
		expect((await cloud.call("DELETE", "/v1/admin/gateway/keys/..%2Fsettings", null, cloud.owner)).status).toBe(404);
		expect(seen).toHaveLength(before);
	});

	it("passes on why ApiDoct refuses", async () => {
		const { cloud } = await start({ api: () => json({ error: { message: "key is required" } }, 400) });
		const { status, data } = await cloud.call("POST", "/v1/admin/gateway/keys", { platform: "groq" }, cloud.owner);
		expect([status, data.error.message]).toEqual([400, "key is required"]);
	});

	it("says so when no gateway is set, and keeps the own providers", async () => {
		const cloud = await setup();
		expect((await cloud.call("GET", "/v1/admin/gateway", null, cloud.owner)).status).toBe(404);
		expect((await cloud.call("GET", "/v1/admin/me", null, cloud.owner)).data.gateway).toBe(false);
	});
});

describe.each(backends())("ApiDoct's own copy (%s)", (name, makeStore, empty) => {
	it("gives back the newest copy, only for its token", async () => {
		await empty();
		const { app } = await setup({}, ENV, makeStore());
		const send = (method, token, startedAt, data) =>
			app(
				new Request("https://kite-cloud.example/v1/gateway/backup", {
					method,
					headers: {
						...(token ? { Authorization: `Bearer ${token}` } : {}),
						...(startedAt ? { "X-Backup-Started-At": String(startedAt) } : {}),
					},
					body: data,
				}),
			);
		expect((await send("GET")).status).toBe(401);
		expect((await send("PUT", "wrong", 1, new Uint8Array([1]))).status).toBe(401);
		expect((await send("GET", COPY_TOKEN)).status).toBe(404);
		const bytes = new Uint8Array([0, 255, 13, 10, 128]);
		expect((await send("PUT", COPY_TOKEN, 1000, new Uint8Array([9]))).status).toBe(200);
		expect((await send("PUT", COPY_TOKEN, 2000, bytes)).status).toBe(200);
		expect((await send("PUT", COPY_TOKEN, 1000, new Uint8Array([7]))).status).toBe(409);
		expect((await send("PUT", COPY_TOKEN, null, bytes)).status).toBe(400);
		expect((await send("PUT", COPY_TOKEN, 3000, new Uint8Array())).status).toBe(400);
		const response = await send("GET", COPY_TOKEN);
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
	});

	it("is closed while no token is set", async () => {
		const { app } = await setup({}, {}, makeStore());
		const request = new Request("https://kite-cloud.example/v1/gateway/backup", {
			headers: { Authorization: "Bearer undefined" },
		});
		expect((await app(request)).status).toBe(401);
	});
});

/** A Kite Cloud in front of an ApiDoct whose answers the test decides. */
async function start({ chat = () => answer("hi"), ping = () => json({ ok: true }), api = manage } = {}, look = () => {}) {
	const seen = [];
	const gateway = (body, init, url) => {
		const path = new URL(url).pathname;
		if (path === "/api/ping") return ping();
		seen.push({ method: init.method || "GET", path, body, auth: init.headers.Authorization });
		if (path !== "/v1/chat/completions") return api(path);
		look(init);
		return chat(body);
	};
	return { cloud: await setup({ [HOST]: gateway }, ENV), seen };
}

function manage(path) {
	const answers = {
		"/api/keys": [
			{ id: 7, platform: "groq", label: "A", maskedKey: "gsk_...wxyz", status: "healthy", enabled: true, limits: { rpm: 5 }, usage: {}, cooldowns: [] },
		],
		"/api/models": [{ id: 3, platform: "groq", modelId: "llama", displayName: "Llama", enabled: true }],
		"/v1/models": { data: [{ id: "auto" }, { id: "llama", context_window: 8000 }] },
		"/api/fallback/routing": { strategy: "balanced" },
		"/api/keys/providers": { providers: [{ platform: "groq", name: "Groq", keyless: false }] },
	};
	return json(answers[path] || { success: true });
}

/** What a host says itself while the service behind it starts. */
function starting() {
	return new Response("<html>Bad gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } });
}

function justAMoment() {
	return new Response("<title>Just a moment...</title>", {
		status: 429,
		headers: { "Content-Type": "text/html", "cf-mitigated": "challenge" },
	});
}

function answer(content) {
	return json({ choices: [{ message: { role: "assistant", content } }], usage: { prompt_tokens: 5, completion_tokens: 5 } });
}

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}
