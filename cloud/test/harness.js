import { gunzipSync } from "node:zlib";
import { expect } from "vitest";
import createApp from "../src/app.js";
import memoryStore from "../src/memoryStore.js";
import { keys, token } from "./jwt.js";

/** A Kite Cloud with Clerk, providers and a clock that tests control. */
const FAPI = "kite-test.clerk.accounts.dev";
const ORIGIN = "https://kite-cloud.example";
export const SECRET = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const ENV = {
	CLERK_PUBLISHABLE_KEY: `pk_test_${btoa(`${FAPI}$`)}`,
	PUBLIC_URL: ORIGIN,
	PROVIDER_KEY_SECRET: SECRET,
	ADMIN_USER_IDS: "user_owner",
	DAILY_REQUESTS: "100",
};

/**
 * A Kite Cloud with providers whose answers the test decides:
 * behaviour[providerHost] = (body, init, url) => Response
 */
export async function setup(behaviour = {}, extraEnv = {}, store = memoryStore()) {
	const { pair, jwk } = await keys();
	const sent = [];
	let clock = Date.UTC(2026, 11, 21, 12);
	const fetch = async (url, init = {}) => {
		if (url === `https://${FAPI}/.well-known/jwks.json`) {
			return new Response(JSON.stringify({ keys: [jwk] }));
		}
		const host = new URL(url).host;
		const body = init.body ? JSON.parse(plain(init.body)) : {};
		sent.push({ host, model: body.model, auth: init.headers?.Authorization });
		const answer = behaviour[host] || (() => reply(host));
		return answer(body, init, url);
	};
	const app = createApp({ store, env: { ...ENV, ...extraEnv }, fetch, now: () => clock, pause: async () => {} });
	const call = async (method, path, body, auth, extra = {}) => {
		const response = await app(
			new Request(`${ORIGIN}${path}`, {
				method,
				headers: {
					"Content-Type": "application/json",
					...(auth ? { Authorization: `Bearer ${auth}` } : {}),
					...extra,
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);
		return { status: response.status, data: await response.json().catch(() => null) };
	};
	const seconds = () => Math.floor(clock / 1000);
	const clerkToken = (sub, claims = {}) =>
		token(pair, { iss: `https://${FAPI}`, ...claims, sub, azp: ORIGIN, exp: seconds() + 60 });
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
	return { app, call, store, sent, owner, clerkToken, addProvider, user, tick };
}

/** Kite Cloud packs what it sends to ApiDoct. */
function plain(body) {
	return typeof body === "string" ? body : gunzipSync(Buffer.from(body)).toString();
}

export function reply(host, tokens = 10) {
	return new Response(
		JSON.stringify({
			choices: [{ message: { role: "assistant", content: `from ${host}` }, finish_reason: "stop" }],
			usage: { prompt_tokens: tokens, completion_tokens: tokens },
		}),
		{ status: 200 },
	);
}

export const ask = (model) => ({ model, messages: [{ role: "user", content: "hi" }] });
