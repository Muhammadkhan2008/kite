import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import backends from "./backends.js";
import { ask, setup } from "./harness.js";

const ok = (usage = { prompt_tokens: 5, completion_tokens: 5 }) =>
	Response.json({ choices: [{ message: { content: "done" } }], usage });
const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

describe.each(backends())("Kite Cloud limits, retries and failures on %s", (name, make, empty) => {
	beforeEach(empty);
	afterEach(() => vi.restoreAllMocks());

	async function start(answer, extraEnv = {}) {
		const store = make();
		const kite = await setup({ "a.example": answer || (() => ok()) }, extraEnv, store);
		await kite.addProvider({ name: "A", baseUrl: "https://a.example/v1", key: "k-a", models: "fast" });
		const amy = await kite.user("user_amy");
		const usage = async (token = amy) => (await kite.call("GET", "/v1/me", null, token)).data.usage;
		return { ...kite, store, amy, usage };
	}

	it("lets only as many requests through as the limit when many arrive at once", async () => {
		const { call, amy, owner, usage, sent } = await start(async () => {
			await wait(30);
			return ok();
		});
		await call("POST", "/v1/admin/settings", { dailyRequests: 3 }, owner);
		const results = await Promise.all(
			Array.from({ length: 12 }, () => call("POST", "/v1/chat/completions", ask("fast"), amy)),
		);
		const codes = results.map((result) => result.status).sort();
		expect(codes.filter((code) => code === 200)).toHaveLength(3);
		expect(codes.filter((code) => code === 429)).toHaveLength(9);
		expect(sent).toHaveLength(3);
		expect((await usage()).requests).toBe(3);
	});

	it("passes on only what the plan pays for", async () => {
		const bodies = [];
		const { call, amy } = await start((body) => {
			bodies.push(body);
			return ok();
		});
		const tool = { type: "function", function: { name: "read_file", parameters: {} } };
		const extra = {
			max_completion_tokens: 900_000,
			n: 50,
			best_of: 50,
			web_search_options: {},
			plugins: [{ id: "web" }],
			service_tier: "priority",
			stream: true,
			tools: [tool, { type: "web_search" }],
			tool_choice: "auto",
			temperature: 0.2,
		};
		const send = (more) => call("POST", "/v1/chat/completions", { ...ask("fast"), ...more }, amy);
		expect((await send(extra)).status).toBe(200);
		expect(bodies[0]).toEqual({
			model: "fast",
			messages: ask("fast").messages,
			tools: [tool],
			tool_choice: "auto",
			temperature: 0.2,
			stream: false,
			max_tokens: 8192,
		});
		// The newer name of the same wish is heard, within the plan.
		await send({ max_completion_tokens: 100 });
		expect(bodies[1].max_tokens).toBe(100);
		// No tools left: providers refuse an empty list.
		await send({ tools: [{ type: "web_search" }], tool_choice: "auto" });
		expect(bodies[2]).not.toHaveProperty("tools");
		expect(bodies[2]).not.toHaveProperty("tool_choice");
	});

	it("holds a model's own limit for requests at once too", async () => {
		const { call, amy, owner, sent } = await start(async () => {
			await wait(30);
			return ok();
		});
		await call("POST", "/v1/admin/settings", { modelLimits: "fast = 2" }, owner);
		await Promise.all(
			Array.from({ length: 6 }, () => call("POST", "/v1/chat/completions", ask("fast"), amy)),
		);
		expect(sent).toHaveLength(2);
	});

	it("runs and counts a request sent twice with one key only once", async () => {
		const { call, amy, usage, sent, user } = await start(async () => {
			await wait(30);
			return ok();
		});
		const key = { "Idempotency-Key": "11111111-aaaa" };
		const send = (token) => call("POST", "/v1/chat/completions", ask("fast"), token, key);
		const both = await Promise.all([send(amy), send(amy)]);
		expect(both.map((result) => result.status)).toEqual([200, 200]);
		expect(both[1].data).toEqual(both[0].data);
		// The phone lost the answer and asks again a little later.
		expect((await send(amy)).status).toBe(200);
		expect(sent).toHaveLength(1);
		expect((await usage()).requests).toBe(1);
		// Another user's key with the same text is another request.
		await send(await user("user_ben"));
		expect(sent).toHaveLength(2);
	});

	it("tries again after a failed answer with the same key", async () => {
		let calls = 0;
		const { call, amy, tick } = await start(() => {
			calls++;
			return calls === 1 ? new Response("{}", { status: 500 }) : ok();
		});
		const key = { "Idempotency-Key": "22222222-aaaa" };
		expect((await call("POST", "/v1/chat/completions", ask("fast"), amy, key)).status).toBe(503);
		tick(31_000);
		expect((await call("POST", "/v1/chat/completions", ask("fast"), amy, key)).status).toBe(200);
	});

	it("ends the request at the provider when the user stops it, and does not count it", async () => {
		let aborted = false;
		const { call, amy, owner, usage, sent } = await start(
			(body, init) =>
				new Promise((resolve, reject) => {
					init.signal.addEventListener("abort", () => {
						aborted = true;
						reject(new DOMException("Aborted", "AbortError"));
					});
				}),
		);
		const running = call("POST", "/v1/chat/completions", ask("fast"), amy, { "Idempotency-Key": "33333333-aaaa" });
		while (!sent.length) await wait(5);
		expect((await call("POST", "/v1/chat/stop", { key: "33333333-aaaa" }, amy)).data.stopped).toBe(true);
		expect((await running).status).toBe(499);
		expect(aborted).toBe(true);
		expect((await usage()).requests).toBe(0);
		// The key stays usable: a stop is not the provider failing.
		const { health } = (await call("GET", "/v1/admin/overview", null, owner)).data;
		expect(health.providers[0].health.pausedFor).toBe(0);
		expect((await call("POST", "/v1/chat/stop", { key: "33333333-aaaa" }, amy)).data.stopped).toBe(false);
	});

	it("does not reset the limit or lift a block when the account is deleted", async () => {
		const { call, amy, owner, usage, user, store } = await start();
		await call("POST", "/v1/admin/settings", { dailyRequests: 2 }, owner);
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		expect((await call("DELETE", "/v1/me", null, amy)).data.deleted).toBe(true);
		expect(await store.getUser("clerk-user_amy")).toBe(null);
		expect(await store.recentUsage("clerk-user_amy", 5)).toEqual([]);
		const again = await user("user_amy");
		expect((await usage(again)).requests).toBe(2);
		expect((await call("POST", "/v1/chat/completions", ask("fast"), again)).status).toBe(429);

		const ben = await user("user_ben");
		await store.updateUser("clerk-user_ben", { blocked: true });
		expect((await call("DELETE", "/v1/me", null, ben)).status).toBe(200);
		expect(await user("user_ben")).toBeUndefined();
	});

	it("counts an answer whose provider reports no usage, and never a negative one", async () => {
		const answers = [ok(null), ok({ prompt_tokens: -50, completion_tokens: "x" })];
		const { call, amy, usage } = await start(() => answers.shift());
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		const first = (await usage()).tokens;
		expect(first).toBeGreaterThan(5);
		await call("POST", "/v1/chat/completions", ask("fast"), amy);
		expect(await usage()).toMatchObject({ requests: 2, tokens: 2 * first });
	});

	it("takes pictures and counts them as pictures, not as text", async () => {
		const bodies = [];
		const { call, amy, usage } = await start((body) => {
			bodies.push(body);
			return ok(null);
		});
		const url = `data:image/jpeg;base64,${"A".repeat(1_500_000)}`;
		const content = [{ type: "image_url", image_url: { url } }, { type: "text", text: "Build this" }];
		const messages = [{ role: "user", content }];
		expect((await call("POST", "/v1/chat/completions", { ...ask("fast"), messages }, amy)).status).toBe(200);
		expect(bodies[0].messages).toEqual(messages);
		const { tokens } = await usage();
		expect(tokens).toBeGreaterThan(1600);
		expect(tokens).toBeLessThan(2000);
	});

	it("does not leave usage behind when the account is deleted during an answer", async () => {
		const { call, amy, store, sent } = await start(async () => {
			await wait(60);
			return ok();
		});
		const running = call("POST", "/v1/chat/completions", ask("fast"), amy);
		while (!sent.length) await wait(5);
		await call("DELETE", "/v1/me", null, amy);
		expect((await running).status).toBe(200);
		expect(await store.recentUsage("clerk-user_amy", 5)).toEqual([]);
	});

	it("hides a server failure from the user and shows it to the team", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const { call, amy, owner, store } = await start();
		const real = store.recentUsage;
		store.recentUsage = async () => {
			throw new Error("connect postgres://role:secret@db failed");
		};
		const broken = await call("GET", "/v1/me", null, amy);
		expect(broken.status).toBe(500);
		expect(broken.data.error.message).not.toMatch(/postgres|secret/);
		store.recentUsage = real;
		const { errors } = (await call("GET", "/v1/admin/overview", null, owner)).data;
		expect(errors[0]).toMatchObject({ route: "GET /v1/me" });
		expect(broken.data.error.message).toContain(errors[0].id);
		expect(JSON.stringify(errors) + log.mock.calls.join()).not.toContain("secret");
	});

	it("reports health without details and refuses a flood of sign-in codes", async () => {
		const { call, store } = await start(null, { RENDER_GIT_COMMIT: "abc123" });
		vi.spyOn(console, "error").mockImplementation(() => {});
		expect((await call("GET", "/v1/health")).data).toEqual({ ok: true, database: true, version: "abc123" });
		store.ping = async () => {
			throw new Error("down");
		};
		expect(await call("GET", "/v1/health")).toEqual({
			status: 503,
			data: { ok: false, database: false, version: "abc123" },
		});
		const codes = [];
		for (let i = 0; i < 35; i++) codes.push((await call("POST", "/v1/auth/device", {})).status);
		expect(codes.filter((code) => code === 429).length).toBeGreaterThanOrEqual(5);
	});

	it("does not pass a provider's account ids on, and rejects an empty request", async () => {
		const { call, amy } = await start(() =>
			Response.json({ error: { message: "Bad schema for org-abcdefgh12 key sk-proj-12345678" } }, { status: 400 }),
		);
		const bad = await call("POST", "/v1/chat/completions", ask("fast"), amy);
		expect(bad.status).toBe(400);
		expect(bad.data.error.message).toMatch(/^Bad schema for/);
		expect(bad.data.error.message).not.toMatch(/abcdefgh|12345678/);
		expect((await call("POST", "/v1/chat/completions", { model: "fast" }, amy)).data.error.code).toBe("kite_request");
	});
});
