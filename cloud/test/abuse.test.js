import { describe, expect, it } from "vitest";
import backends from "./backends.js";
import { reply, setup } from "./harness.js";

/** What someone with a changed Kite app, or none at all, may try. */
const HOST = "one.example";
const PROVIDER = { name: "One", baseUrl: `https://${HOST}/v1`, key: "sk-one", models: "m" };
const ask = (text = "hi") => ({ messages: [{ role: "user", content: text }] });

describe("a changed app and the daily limits", () => {
	it("cannot name its own limit, plan or user", async () => {
		const cloud = await setup({}, { DAILY_REQUESTS: "1" });
		await cloud.addProvider(PROVIDER);
		const token = await cloud.user();
		const send = (n) =>
			cloud.call(
				"POST",
				"/v1/chat/completions",
				{ ...ask(), user: `user_${n}`, plan: "pro", limits: { dailyRequests: 9999 }, dailyRequests: 9999 },
				token,
				{ "X-Kite-Usage": "0/9999", "X-User-Id": `user_${n}`, "X-Forwarded-For": `10.0.0.${n}`, "Idempotency-Key": `key-number-${n}` },
			);
		expect((await send(1)).status).toBe(200);
		expect((await send(2)).data.error.code).toBe("kite_quota");
		expect((await send(3)).data.error.code).toBe("kite_quota");
	});

	it("gets no fresh limit from signing in again or deleting the account", async () => {
		const cloud = await setup({}, { DAILY_REQUESTS: "1" });
		await cloud.addProvider(PROVIDER);
		const first = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask(), first)).status).toBe(200);
		const second = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask(), second)).status).toBe(429);
		await cloud.call("DELETE", "/v1/me", null, second);
		const third = await cloud.user();
		expect((await cloud.call("POST", "/v1/chat/completions", ask(), third)).status).toBe(429);
	});

	it("cannot pass the token limit with many large requests at once", async () => {
		const large = "word ".repeat(8000);
		const cloud = await setup(
			{ [HOST]: () => reply("ok", 5000) },
			{ DAILY_REQUESTS: "100", DAILY_TOKENS: "20000" },
		);
		await cloud.addProvider(PROVIDER);
		const token = await cloud.user();
		const answers = await Promise.all(
			Array.from({ length: 20 }, () => cloud.call("POST", "/v1/chat/completions", ask(large), token)),
		);
		expect(answers.filter((answer) => answer.status === 200).length).toBeLessThanOrEqual(3);
		expect((await cloud.call("GET", "/v1/me", null, token)).data.usage.tokens).toBeLessThanOrEqual(30000);
	});

	it("cannot keep the providers busy for free by stopping every request", async () => {
		const cloud = await setup(
			{ [HOST]: (body, init) => new Promise((_, no) => init.signal.addEventListener("abort", () => no(init.signal.reason))) },
			{ DAILY_REQUESTS: "5" },
		);
		await cloud.addProvider(PROVIDER);
		const token = await cloud.user();
		for (let n = 0; n < 12; n++) {
			const key = `stopped-${n}`;
			const running = cloud.call("POST", "/v1/chat/completions", ask(), token, { "Idempotency-Key": key });
			await new Promise((done) => setTimeout(done, 5));
			await cloud.call("POST", "/v1/chat/stop", { key }, token);
			await running;
		}
		expect(cloud.sent.length).toBeLessThanOrEqual(5);
		expect((await cloud.call("GET", "/v1/me", null, token)).data.usage.requests).toBe(0);
	});

	it("counts an answer whose provider says it used nothing", async () => {
		const cloud = await setup({ [HOST]: () => reply("an answer", 0) });
		await cloud.addProvider(PROVIDER);
		const token = await cloud.user();
		await cloud.call("POST", "/v1/chat/completions", ask("a question of some length"), token);
		expect((await cloud.call("GET", "/v1/me", null, token)).data.usage.tokens).toBeGreaterThan(5);
	});
});

describe.each(backends())("one mailbox, one account (%s)", (_, makeStore, empty) => {
	async function start(env) {
		await empty();
		const cloud = await setup({}, { DAILY_REQUESTS: "1", ...env }, makeStore());
		await cloud.addProvider(PROVIDER);
		const signIn = async (sub, email, claims = {}) => {
			const begun = (await cloud.call("POST", "/v1/auth/device")).data;
			const identity = await cloud.clerkToken(sub, { email, email_verified: true, ...claims });
			const approved = await cloud.call("POST", "/v1/auth/approve", { userCode: begun.userCode }, identity);
			const { data } = await cloud.call("POST", "/v1/auth/token", { deviceCode: begun.deviceCode });
			return { status: approved.status, message: approved.data.error?.message, token: data.token };
		};
		const chat = async (token) => (await cloud.call("POST", "/v1/chat/completions", ask(), token)).status;
		return { ...cloud, signIn, chat };
	}

	it("a deleted and new Clerk sign-in with the same address keeps today's use", async () => {
		const { signIn, chat } = await start();
		expect(await chat((await signIn("user_a", "amy.k@gmail.com")).token)).toBe(200);
		for (const [n, email] of ["amy.k@gmail.com", "AmyK@gmail.com", "a.m.y.k+two@googlemail.com"].entries()) {
			expect(await chat((await signIn(`user_again${n}`, email)).token)).toBe(429);
		}
		expect(await chat((await signIn("user_b", "bob@example.com")).token)).toBe(200);
	});

	it("deleting both the Kite account and the Clerk sign-in changes nothing", async () => {
		const { signIn, chat, call } = await start();
		const { token } = await signIn("user_a", "amy@example.com");
		expect(await chat(token)).toBe(200);
		await call("DELETE", "/v1/me", null, token);
		expect(await chat((await signIn("user_new", "amy@example.com")).token)).toBe(429);
	});

	it("a block stays with the mailbox", async () => {
		const { signIn, call, owner } = await start();
		await signIn("user_a", "amy@example.com");
		await call("POST", "/v1/admin/users/clerk-user_a/block", { blocked: true }, owner);
		expect((await signIn("user_new", "amy@example.com")).status).toBe(403);
	});

	it("an address Clerk has not verified opens no one else's account", async () => {
		const { signIn, chat } = await start();
		await chat((await signIn("user_a", "amy@example.com")).token);
		const other = await signIn("user_x", "amy@example.com", { email_verified: false });
		expect(await chat(other.token)).toBe(200);
	});

	it("test addresses, which need no mailbox, make no account", async () => {
		const { signIn } = await start();
		expect(await signIn("user_t", "x1+clerk_test@example.com")).toMatchObject({
			status: 403,
			message: "Test addresses cannot make an account. Use your own email.",
		});
	});

	it("stores no address, and the console shows no hash", async () => {
		const { signIn, store, call, owner } = await start();
		await signIn("user_a", "amy@example.com");
		expect(JSON.stringify(await store.getUser("clerk-user_a"))).not.toContain("amy@");
		const { data } = await call("GET", "/v1/admin/users/clerk-user_a", null, owner);
		const list = await call("GET", "/v1/admin/users", null, owner);
		expect(JSON.stringify([data, list.data])).not.toMatch(/"mail"/);
	});
});

describe("many accounts from one connection", () => {
	const from = (address) => ({ "X-Forwarded-For": address });
	async function join(cloud, sub, address) {
		const start = (await cloud.call("POST", "/v1/auth/device", null, null, from(address))).data;
		return cloud.call("POST", "/v1/auth/approve", { userCode: start.userCode }, await cloud.clerkToken(sub), from(address));
	}

	it("get a limit per day; people who have an account still sign in", async () => {
		const cloud = await setup({}, { JOINS_PER_DAY: "5" });
		const results = [];
		for (let n = 0; n < 8; n++) results.push((await join(cloud, `user_new${n}`, "203.0.113.7")).status);
		expect(results).toEqual([200, 200, 200, 200, 200, 429, 429, 429]);
		expect((await join(cloud, "user_new0", "203.0.113.7")).status).toBe(200);
		expect((await join(cloud, "user_other", "203.0.113.8")).status).toBe(200);
		cloud.tick(24 * 60 * 60 * 1000);
		expect((await join(cloud, "user_new7", "203.0.113.7")).status).toBe(200);
	});
});
