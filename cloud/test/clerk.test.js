import { describe, expect, it } from "vitest";
import { fakeNetwork } from "../dev-server.js";
import createApp from "../src/app.js";
import { frontendApiOf } from "../src/clerk.js";
import memoryStore from "../src/memoryStore.js";
import { keys, token } from "./jwt.js";

const FAPI = "kite-test.clerk.accounts.dev";
const PK = `pk_test_${btoa(`${FAPI}$`)}`;
const ORIGIN = "https://kite-cloud.example";

const ENV = {
	MODEL: "m-1",
	UPSTREAM_URL: "https://model.example/v1",
	UPSTREAM_KEY: "server-secret",
	CLERK_PUBLISHABLE_KEY: PK,
	PUBLIC_URL: ORIGIN,
	DAILY_REQUESTS: "5",
};

async function setup(env = {}) {
	const { pair, jwk } = await keys();
	const network = fakeNetwork();
	const calls = [];
	const fetch = async (url, init) => {
		calls.push(url);
		if (url === `https://${FAPI}/.well-known/jwks.json`) {
			return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
		}
		return network(url, init);
	};
	const app = createApp({ store: memoryStore(), env: { ...ENV, ...env }, fetch });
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
		return { status: response.status, data: await response.json().catch(() => null), response };
	};
	const now = Math.floor(Date.now() / 1000);
	const claims = { iss: `https://${FAPI}`, sub: "user_1", azp: ORIGIN, exp: now + 60, nbf: now - 1 };
	return { call, pair, claims, app, calls };
}

describe("Kite Cloud with Clerk", () => {
	it("reads the Frontend API from the publishable key", () => {
		expect(frontendApiOf(PK)).toBe(FAPI);
		expect(() => frontendApiOf("sk_test_x")).toThrow();
	});

	it("links the phone after the user approves its code on the sign-in page", async () => {
		const { call, pair, claims } = await setup();
		const status = await call("GET", "/v1/status");
		expect(status.data.signIn).toEqual(["clerk"]);
		expect(status.data.ok).toBe(true);

		const start = (await call("POST", "/v1/auth/device")).data;
		expect(start.userCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
		expect(start.verificationUri).toBe(`${ORIGIN}/signin?code=${start.userCode}`);

		const waiting = await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode });
		expect(waiting.data.pending).toBe(true);

		const jwt = await token(pair, claims);
		const ok = await call("POST", "/v1/auth/approve", { userCode: start.userCode, name: "Sana" }, jwt);
		expect(ok.status).toBe(200);

		const done = await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode });
		expect(done.data.user.login).toBe("Sana");
		expect(done.data.token).toMatch(/^kc_/);

		const me = await call("GET", "/v1/me", null, done.data.token);
		expect(me.data.user.login).toBe("Sana");

		// The code works once, and the device code is gone after use.
		const again = await call("POST", "/v1/auth/approve", { userCode: start.userCode }, jwt);
		expect(again.status).toBe(400);
		const reuse = await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode });
		expect(reuse.status).toBe(400);
	});

	it("refuses tokens that are forged, expired, from another app or another site", async () => {
		const { call, pair, claims } = await setup();
		const start = (await call("POST", "/v1/auth/device")).data;
		const other = await keys();
		const cases = [
			["nonsense", "not-a-token"],
			["wrong key", await token(other.pair, claims)],
			["expired", await token(pair, { ...claims, exp: claims.exp - 3600 })],
			["other app", await token(pair, { ...claims, iss: "https://evil.clerk.accounts.dev" })],
			["other site", await token(pair, { ...claims, azp: "https://evil.example" })],
			["unknown key id", await token(pair, claims, "k9")],
		];
		for (const [, jwt] of cases) {
			const result = await call("POST", "/v1/auth/approve", { userCode: start.userCode }, jwt);
			expect(result.status).toBe(401);
		}
		const waiting = await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode });
		expect(waiting.data.pending).toBe(true);
	});

	it("does not ask Clerk for its keys again for every forged token", async () => {
		const { call, pair, claims, calls } = await setup();
		const { userCode } = (await call("POST", "/v1/auth/device")).data;
		for (let i = 0; i < 6; i++) {
			const forged = await token(pair, claims, `made-up-${i}`);
			expect((await call("POST", "/v1/auth/approve", { userCode }, forged)).status).toBe(401);
		}
		expect(calls.filter((url) => url.endsWith("jwks.json"))).toHaveLength(1);
		expect((await call("POST", "/v1/auth/approve", { userCode }, await token(pair, claims))).status).toBe(200);
	});

	it("serves the sign-in page without echoing the request into it", async () => {
		const { app } = await setup();
		const response = await app(new Request(`${ORIGIN}/signin?code=<script>alert(1)</script>`));
		const html = await response.text();
		expect(response.headers.get("content-type")).toContain("text/html");
		expect(response.headers.get("x-frame-options")).toBe("DENY");
		expect(html).toContain(`https://${FAPI}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`);
		expect(html).toContain(PK);
		expect(html).not.toContain("alert(1)");
	});

	it("sends browsers the security headers on pages and answers", async () => {
		const { app } = await setup();
		for (const path of ["/signin", "/admin"]) {
			const { headers } = await app(new Request(`${ORIGIN}${path}`));
			expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
			expect(headers.get("x-content-type-options")).toBe("nosniff");
			expect(headers.get("strict-transport-security")).toContain("max-age=");
		}
		const refused = await app(new Request(`${ORIGIN}/v1/me`));
		expect(refused.status).toBe(401);
		expect(refused.headers.get("x-content-type-options")).toBe("nosniff");
		expect(refused.headers.get("cache-control")).toBe("no-store");
	});

	it("answers uptime checks that use HEAD", async () => {
		const { app } = await setup();
		for (const path of ["/admin", "/signin", "/v1/health", "/v1/status"]) {
			const response = await app(new Request(`${ORIGIN}${path}`, { method: "HEAD" }));
			expect([path, response.status]).toEqual([path, 200]);
		}
		const me = await app(new Request(`${ORIGIN}/v1/me`, { method: "HEAD" }));
		expect(me.status).toBe(401);
	});

	it("does not call the provider while it has no provider key", async () => {
		const { call, pair, claims, calls } = await setup({ UPSTREAM_KEY: "" });
		const start = (await call("POST", "/v1/auth/device")).data;
		await call("POST", "/v1/auth/approve", { userCode: start.userCode }, await token(pair, claims));
		const session = (await call("POST", "/v1/auth/token", { deviceCode: start.deviceCode })).data.token;
		const answer = await call(
			"POST",
			"/v1/chat/completions",
			{ model: "m-1", messages: [{ role: "user", content: "hi" }] },
			session,
		);
		expect(answer.status).toBe(503);
		expect(calls.some((url) => url.includes("/chat/completions"))).toBe(false);
		expect((await call("GET", "/v1/status")).data.ok).toBe(false);
	});

	it("is not ready without the public address the sign-in page lives at", async () => {
		const app = createApp({ store: memoryStore(), env: { ...ENV, PUBLIC_URL: "" } });
		const status = await (await app(new Request(`${ORIGIN}/v1/status`))).json();
		expect(status.ok).toBe(false);
	});
});
