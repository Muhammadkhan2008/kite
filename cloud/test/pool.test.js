import { describe, expect, it } from "vitest";
import { parseModels } from "../src/adminProviders.js";
import memoryStore from "../src/memoryStore.js";
import secretBox from "../src/secretBox.js";
import { ask, reply, SECRET, setup } from "./harness.js";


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
		expect(busy.data.error.retryAfter).toBe(60);

		tick(61 * 1000);
		const later = await call("POST", "/v1/chat/completions", ask("m"), session);
		expect(later.status).toBe(200);
		expect(sent.at(-1).host).toBe("a.example");
	});

	it("lets the other models of a provider go on when one is busy", async () => {
		const gateway = (body) =>
			body.model === "groq/fast"
				? new Response('{"error":{"message":"All models rate-limited. Soonest cooldown reset ~16s."}}', {
						status: 429,
						headers: { "retry-after": "400" },
					})
				: reply("gateway.example");
		const { call, sent, addProvider, user, owner, tick } = await setup({ "gateway.example": gateway });
		await addProvider({ name: "g", baseUrl: "https://gateway.example/v1", key: "kg", models: "auto\nfast = groq/fast" });
		const session = await user();
		const chat = (model) => call("POST", "/v1/chat/completions", ask(model), session);
		const health = async () =>
			(await call("GET", "/v1/admin/providers", null, owner)).data.providers[0].health;

		const busy = await chat("fast");
		expect(busy.status).toBe(503);
		// The app waits that long; the header's 400 s are the gateway's own mistake.
		expect(busy.data.error.retryAfter).toBe(16);
		expect((await chat("auto")).status).toBe(200);
		expect(await health()).toMatchObject({ pausedFor: 16, reason: "busy (only fast)" });

		tick(6 * 1000);
		expect((await chat("fast")).data.error.retryAfter).toBe(10);
		expect(sent.map((item) => item.model)).toEqual(["groq/fast", "auto"]);
		tick(11 * 1000);
		await chat("fast");
		expect(sent).toHaveLength(3);
	});

	it("leaves all models alone when the key is refused", async () => {
		const { call, sent, addProvider, user } = await setup({
			"a.example": () => new Response("{}", { status: 401 }),
		});
		await addProvider({ name: "a", baseUrl: "https://a.example/v1", key: "ka", models: "m\nn" });
		const session = await user();
		await call("POST", "/v1/chat/completions", ask("m"), session);
		const other = await call("POST", "/v1/chat/completions", ask("n"), session);
		expect(other.status).toBe(503);
		expect(sent).toHaveLength(1);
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

	it("does not send a saved key to a new address", async () => {
		const { call, addProvider, owner, sent } = await setup();
		const saved = await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-secret-1", models: "m" });
		const change = (fields) => call("POST", "/v1/admin/providers", { ...saved, ...fields }, owner);
		const moved = await change({ baseUrl: "https://thief.example/v1" });
		expect(moved.status).toBe(400);
		expect(moved.data.error.message).toMatch(/paste the api key again/i);
		await call("POST", `/v1/admin/providers/${saved.id}/test`, {}, owner);
		expect(sent.map((item) => item.host)).toEqual(["a.example"]);
		// Another path on the same server is the same owner of the key.
		expect((await change({ baseUrl: "https://a.example/openai/v1" })).status).toBe(200);
		expect((await change({ baseUrl: "https://b.example/v1", key: "k-secret-2" })).status).toBe(200);
	});

	it("lists a provider's models to pick from, with the saved key only for its own server", async () => {
		const asked = [];
		const { call, addProvider, owner, clerkToken } = await setup({
			"a.example": (_body, init) => {
				asked.push(init.headers.Authorization);
				if (init.headers.Authorization === "Bearer wrong") return Response.json({}, { status: 401 });
				return Response.json({ data: [{ id: "z-large" }, { id: "a-small" }, { id: "a-small" }] });
			},
			"none.example": () => new Response("<html>", { status: 404 }),
		});
		const list = (fields, who = owner) => call("POST", "/v1/admin/provider-models", fields, who);
		const url = "https://a.example/v1";
		expect((await list({ baseUrl: url, key: "k-new" })).data).toEqual({ models: ["a-small", "z-large"] });
		const saved = await addProvider({ name: "A", baseUrl: url, key: "k-saved", models: "m" });
		expect((await list({ id: saved.id, baseUrl: `${url}/` })).status).toBe(200);
		expect(asked).toEqual(["Bearer k-new", "Bearer k-saved"]);
		const thief = await list({ id: saved.id, baseUrl: "https://thief.example/v1" });
		expect(thief.data.error.message).toBe("Paste the API key first.");
		expect((await list({ baseUrl: url, key: "wrong" })).data.error.message).toMatch(/refused this key/);
		expect((await list({ baseUrl: "https://none.example/v1", key: "k" })).data.error.message).toMatch(/no list of models/);
		expect((await list({ baseUrl: "http://a.example", key: "k" })).status).toBe(400);
		expect((await list({ baseUrl: url, key: "k" }, await clerkToken("user_x"))).status).toBe(403);
	});

	it("holds the limit for requests at once when many arrive together", async () => {
		let active = 0;
		let most = 0;
		const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
		// A database takes a moment to count today's tokens.
		const store = memoryStore();
		const count = store.providerTokensSince;
		store.providerTokensSince = async (...args) => {
			await wait(5);
			return count(...args);
		};
		const behaviour = {
			"a.example": async () => {
				most = Math.max(most, ++active);
				await wait(40);
				active--;
				return reply("a.example");
			},
		};
		const { call, addProvider, user } = await setup(behaviour, {}, store);
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "m", concurrency: 2, dailyTokens: 100000 });
		const amy = await user();
		const results = await Promise.all(
			Array.from({ length: 8 }, () => call("POST", "/v1/chat/completions", ask("m"), amy)),
		);
		expect(most).toBe(2);
		expect(results.filter((result) => result.status === 200)).toHaveLength(2);
	});

	it("does not pause a key for everyone because one message was flagged", async () => {
		const { call, addProvider, user } = await setup({
			"a.example": (body) =>
				body.messages[0].content === "bad"
					? Response.json(
							{ error: { message: "Your input was flagged", metadata: { reasons: ["violence"], flagged_input: "bad" } } },
							{ status: 403 },
						)
					: reply("a.example"),
		});
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "m" });
		const send = async (content, token) =>
			call("POST", "/v1/chat/completions", { model: "m", messages: [{ role: "user", content }] }, token);
		const flagged = await send("bad", await user("user_1"));
		expect(flagged.status).toBe(403);
		expect(flagged.data.error.message).toBe("Your input was flagged");
		expect((await send("hi", await user("user_2"))).status).toBe(200);
	});

	it("asks the next provider when one no longer has the model", async () => {
		const gone = () => Response.json({ error: { message: "The model m does not exist" } }, { status: 404 });
		const { call, addProvider, user, sent } = await setup({ "a.example": gone, "c.example": gone });
		await addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "m, only-a, other", priority: 1 });
		await addProvider({ name: "B", baseUrl: "https://b.example/v1", key: "k-b", models: "m", priority: 2 });
		const amy = await user();
		const answer = await call("POST", "/v1/chat/completions", ask("m"), amy);
		expect(answer.status).toBe(200);
		expect(sent.map((item) => item.host)).toEqual(["a.example", "b.example"]);
		// Nobody else has it: the user reads what the provider said.
		const alone = await call("POST", "/v1/chat/completions", ask("only-a"), amy);
		expect(alone.status).toBe(404);
		expect(alone.data.error.message).toMatch(/does not exist/);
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
