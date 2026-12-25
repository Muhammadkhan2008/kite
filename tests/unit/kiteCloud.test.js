// @vitest-environment happy-dom
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { fakeNetwork, startDevServer } from "../../cloud/dev-server.js";

const values = vi.hoisted(() => ({ ai: {} }));
vi.mock("lib/settings", () => ({
	default: {
		get value() {
			return values;
		},
		update: async () => {},
	},
}));

const { default: brand } = await import("lib/brand");
const { default: cloud } = await import("ai/cloud");
const { default: aiConfig } = await import("ai/config");
const { friendlyError } = await import("agent/adapters");
const { isSecretPath } = await import("agent/secrets");

let server;
let address;
const realFetch = globalThis.fetch;

beforeAll(async () => {
	server = await startDevServer({
		port: 0,
		env: {
			MODEL: "kite-model",
			PROVIDER_NAME: "Test AI",
			UPSTREAM_URL: "https://model.example/v1",
			UPSTREAM_KEY: "server-key",
			GITHUB_CLIENT_ID: "client",
			DAILY_REQUESTS: "2",
		},
		fetch: fakeNetwork(),
	});
	address = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => server.close());

beforeEach(() => {
	localStorage.clear();
	values.ai = { cloudUrl: address, provider: "kite-cloud" };
	vi.stubGlobal("fetch", realFetch);
});

async function signIn() {
	const start = await cloud.startSignIn();
	return cloud.finishSignIn({ ...start, interval: 0.01 });
}

describe("Kite Cloud in the app", () => {
	it("uses Kite's own server, and is Coming soon in a build without one", () => {
		values.ai = { provider: "kite-cloud" };
		expect(cloud.url()).toMatch(/^https:\/\//);
		expect(cloud.isAvailable()).toBe(true);
		expect(aiConfig.isReady()).toBe(false);
		const { cloudUrl } = brand;
		brand.cloudUrl = "";
		expect(cloud.isAvailable()).toBe(false);
		brand.cloudUrl = cloudUrl;
	});

	it("signs in with a GitHub code and becomes the agent's provider", async () => {
		expect(aiConfig.isReady()).toBe(false);
		const user = await signIn();
		expect(user.login).toBe("kite-tester");
		expect(cloud.session().login).toBe("kite-tester");
		expect(aiConfig.isReady()).toBe(true);
		expect(aiConfig.activeModel()).toBe("kite-model");
		expect(aiConfig.activeBaseUrl()).toBe(`${address}/v1`);
		expect(aiConfig.getKey("kite-cloud")).toMatch(/^kc_/);
		// The cloud session never lands in the provider key store.
		expect(localStorage.getItem("ai.byok.keys")).toBe(null);
	});

	it("runs a model request with no personal key and shows the usage", async () => {
		await signIn();
		const { default: complete } = await import("agent/adapters");
		const reply = await complete({
			system: "",
			messages: [{ role: "user", content: "hello" }],
			tools: [],
		});
		expect(reply.text).toMatch(/fake model/);
		const me = await cloud.me();
		expect(me.usage).toMatchObject({ requests: 1, limitRequests: 2 });
	});

	it("shows the answer in Ask mode, though the server does not stream", async () => {
		await signIn();
		const { default: chat } = await import("ai/client");
		const shown = [];
		const reply = await chat({
			messages: [{ role: "user", content: "hello" }],
			onToken: (_, full) => shown.push(full),
		});
		expect(reply).toMatch(/fake model/);
		expect(shown.at(-1)).toBe(reply);
	});

	it("explains an exhausted daily limit with its reset time", async () => {
		await signIn();
		const { default: complete } = await import("agent/adapters");
		const ask = () =>
			complete({
				system: "",
				messages: [{ role: "user", content: "x" }],
				tools: [],
			});
		let error = null;
		for (let i = 0; i < 3 && !error; i++) {
			error = await ask().then(
				() => null,
				(failure) => failure,
			);
		}
		expect(error?.message).toMatch(/limit is used up.*resets at \d\d:\d\d/);
		expect(error.message).not.toMatch(/T00:00:00/);
	});

	it("drops the session when the server no longer knows it", async () => {
		localStorage.setItem(
			"kite.cloud.session",
			JSON.stringify({ token: "kc_old", login: "x" }),
		);
		await expect(cloud.me()).rejects.toThrow(/Sign in/);
		expect(cloud.session()).toBe(null);
	});

	it("deletes the account and forgets the session", async () => {
		await signIn();
		await cloud.deleteAccount();
		expect(cloud.session()).toBe(null);
	});

	it("words cloud errors for someone without a key", () => {
		const provider = { name: "Kite Cloud", cloud: true };
		expect(friendlyError(401, "x", provider)).toMatch(/sign-in expired/);
		expect(friendlyError(429, "Today's limit... resets at", provider)).toMatch(
			/resets at/,
		);
	});

	it("keeps secret files on the phone", () => {
		for (const path of [
			".env",
			"app/.env.production",
			"keys/release.jks",
			"server.key",
			"cert.pem",
			"android/app/google-services.json",
			".ssh/id_ed25519",
			"credentials.json",
		]) {
			expect(isSecretPath(path), path).toBe(true);
		}
		for (const path of [
			".env.example",
			"src/env.js",
			"keyboard.js",
			"README.md",
		]) {
			expect(isSecretPath(path), path).toBe(false);
		}
	});
});
