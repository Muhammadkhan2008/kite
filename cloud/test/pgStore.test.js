/**
 * Runs the Postgres store against a real database when
 * KITE_TEST_DATABASE_URL points at one with schema.pg.sql applied,
 * connected as the kite_cloud_server role. Skipped otherwise.
 */
import { afterAll, describe, expect, it } from "vitest";
import { fakeNetwork } from "../dev-server.js";
import createApp from "../src/app.js";
import pgStore from "../src/pgStore.js";

const url = process.env.KITE_TEST_DATABASE_URL;
const postgres = url ? (await import("postgres")).default : null;
const sql = url ? postgres(url, { prepare: false, onnotice: () => {} }) : null;

describe.skipIf(!url)("Kite Cloud on Postgres", () => {
	afterAll(() => sql?.end());

	it("keeps sign-ins, sessions and usage, and forgets a deleted account", async () => {
		const store = pgStore(sql);
		const id = `test-${Date.now()}`;
		const now = Date.now();
		await store.addPending({ hash: `h-${id}`, userCode: id.slice(-9), expires: now + 60000 });
		expect(await store.findPending(`h-${id}`, now)).toEqual({ userId: null });
		expect(await store.approvePending(id.slice(-9), id, now)).toBe(true);
		expect(await store.approvePending(id.slice(-9), "someone-else", now)).toBe(false);
		expect(await store.findPending(`h-${id}`, now)).toEqual({ userId: id });
		await store.removePending(`h-${id}`);
		expect(await store.findPending(`h-${id}`, now)).toBe(null);

		await store.upsertUser(id, "Sana");
		await store.upsertUser(id, "Sana K");
		expect(await store.getUser(id)).toMatchObject({ id, login: "Sana K", blocked: false, limits: {} });
		await store.addSession(`s-${id}`, id, now + 60000);
		expect(await store.userForSession(`s-${id}`)).toMatchObject({ id, login: "Sana K" });

		await store.addUsage({ userId: id, at: now, model: "m", input: 10, output: 5, status: 200 });
		await store.addUsage({ userId: id, at: now, model: "m", input: 0, output: 0, status: 502 });
		expect(await store.usageSince(id, now - 1)).toEqual({ requests: 1, tokens: 15 });
		const recent = await store.recentUsage(id, 5);
		expect(recent).toHaveLength(2);
		expect(typeof recent[0].at).toBe("number");

		await store.cleanup(now + 1, now);
		expect(await store.usageSince(id, 0)).toEqual({ requests: 0, tokens: 0 });

		await store.removeUser(id);
		expect(await store.getUser(id)).toBe(null);
		expect(await store.userForSession(`s-${id}`)).toBe(null);
	});

	it("stores providers with their models and counts their usage", async () => {
		const store = pgStore(sql);
		const id = `p-${Date.now()}`;
		const now = Date.now();
		await store.saveProvider({
			id,
			name: "A",
			baseUrl: "https://a.example/v1",
			keyEnc: "v1.x.y",
			keyHint: "1234",
			models: [{ id: "kimi", upstream: "moonshotai/kimi-k2" }],
			rpm: 10,
			concurrency: 5,
			dailyTokens: 500000000,
			priority: 1,
			enabled: true,
		});
		const saved = (await store.listProviders()).find((provider) => provider.id === id);
		expect(saved).toMatchObject({
			name: "A",
			models: [{ id: "kimi", upstream: "moonshotai/kimi-k2" }],
			dailyTokens: 500000000,
			enabled: true,
		});
		await store.saveProvider({ ...saved, enabled: false });
		expect((await store.listProviders()).find((provider) => provider.id === id).enabled).toBe(false);
		const owner = `test-${id}`;
		await store.upsertUser(owner, "Test");
		await store.addUsage({ userId: owner, at: now, model: "kimi", input: 3, output: 4, status: 200, providerId: id });
		expect(await store.providerTokensSince(id, now - 1)).toBe(7);
		expect((await store.providerUsageSince(now - 1))[id]).toEqual({ requests: 1, tokens: 7 });
		expect(typeof (await store.countUsers())).toBe("number");
		await store.removeProvider(id);
		await store.cleanup(now + 1, now);
		expect((await store.listProviders()).some((provider) => provider.id === id)).toBe(false);
	});

	it("runs the whole app on Postgres", async () => {
		const app = createApp({
			store: pgStore(sql),
			env: {
				MODEL: "m-1",
				UPSTREAM_URL: "https://model.example/v1",
				UPSTREAM_KEY: "k",
				GITHUB_CLIENT_ID: "c",
			},
			fetch: fakeNetwork(),
		});
		const call = async (method, path, body, token) =>
			(
				await app(
					new Request(`https://cloud.example${path}`, {
						method,
						headers: {
							"Content-Type": "application/json",
							...(token ? { Authorization: `Bearer ${token}` } : {}),
						},
						body: body ? JSON.stringify(body) : undefined,
					}),
				)
			).json();
		const start = await call("POST", "/v1/auth/device");
		await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode });
		const { token } = await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode });
		const answer = await call("POST", "/v1/chat/completions", {
			model: "m-1",
			messages: [{ role: "user", content: "hi" }],
		});
		expect(answer.error).toBeTruthy();
		await call("POST", "/v1/chat/completions", { model: "m-1", messages: [{ role: "user", content: "hi" }] }, token);
		const me = await call("GET", "/v1/me", null, token);
		expect(me.usage.requests).toBe(1);
		expect((await call("DELETE", "/v1/me", null, token)).deleted).toBe(true);
	});
});
