// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const values = vi.hoisted(() => ({ ai: {} }));
vi.mock("lib/settings", () => ({
	default: {
		get value() {
			return values;
		},
		update: async () => {},
	},
}));
// Packing runs outside of the test's clock; packed.test.js covers it.
vi.mock("ai/packed", () => ({ default: async (init) => init }));

const { default: cloud } = await import("ai/cloud");
const { default: chat } = await import("ai/client");
const { default: complete, friendlyError } = await import("agent/adapters");

/** What Render answers while a sleeping server starts. */
const gateway = () =>
	new Response("<!DOCTYPE html><title>502</title>", { status: 502 });
const json = (data, status = 200) =>
	new Response(JSON.stringify(data), { status });
const answer = () =>
	json({
		choices: [{ message: { content: "done" }, finish_reason: "stop" }],
	});

let fetch;
beforeEach(() => {
	vi.useFakeTimers();
	localStorage.clear();
	values.ai = { cloudUrl: "https://cloud.example", provider: "kite-cloud" };
	fetch = vi.fn();
	vi.stubGlobal("fetch", fetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

const signedIn = () =>
	localStorage.setItem(
		"kite.cloud.session",
		JSON.stringify({
			token: "kc_1",
			login: "sam",
			server: "https://cloud.example",
		}),
	);
const start = { deviceCode: "d", interval: 3, expiresIn: 600 };

describe("a Kite Cloud server that was asleep", () => {
	it("is waited for when the page opens", async () => {
		fetch
			.mockResolvedValueOnce(gateway())
			.mockResolvedValueOnce(gateway())
			.mockResolvedValueOnce(json({ ok: true, model: "m" }));
		const status = cloud.status();
		await vi.advanceTimersByTimeAsync(9000);
		expect(await status).toMatchObject({ ok: true });
		expect(fetch).toHaveBeenCalledTimes(3);
	});

	it("is given up on after a while, in plain words", async () => {
		fetch.mockImplementation(async () => gateway());
		const failed = cloud.status().catch((error) => error.message);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(await failed).toBe(
			"Kite Cloud did not start. Try again in a minute.",
		);
	});

	it("does not wait when Kite's own server refuses", async () => {
		fetch.mockResolvedValue(json({ error: { message: "Paused." } }, 503));
		await expect(cloud.status()).rejects.toThrow("Paused.");
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("keeps a sign-in going through a lost connection and a restart", async () => {
		fetch
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(gateway())
			.mockResolvedValueOnce(json({ pending: true, interval: 3 }))
			.mockResolvedValueOnce(json({ token: "kc_1", user: { login: "sam" } }))
			.mockImplementation(async () => json({ ok: true }));
		const user = cloud.finishSignIn(start);
		await vi.advanceTimersByTimeAsync(15_000);
		expect(await user).toEqual({ login: "sam" });
	});

	it("still ends a sign-in the server refused", async () => {
		fetch.mockResolvedValue(json({ error: { message: "Expired." } }, 400));
		const failed = cloud.finishSignIn(start).catch((error) => error.message);
		await vi.advanceTimersByTimeAsync(4000);
		expect(await failed).toBe("Expired.");
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("is waited for by the agent, as one request with one notice", async () => {
		signedIn();
		for (let i = 0; i < 8; i++) fetch.mockResolvedValueOnce(gateway());
		fetch.mockImplementation(async () => answer());
		const notices = [];
		const reply = complete({
			system: "",
			messages: [{ role: "user", content: "hi" }],
			tools: [],
			onRetry: (_attempt, reason) => notices.push(reason),
		});
		await vi.advanceTimersByTimeAsync(40_000);
		expect((await reply).text).toBe("done");
		expect(notices).toEqual([
			"Kite Cloud is starting. This can take a minute…",
		]);
		const keys = fetch.mock.calls
			.slice(0, 9)
			.map(([, init]) => init.headers["idempotency-key"]);
		expect(new Set(keys).size).toBe(1);
	});

	it("is waited for when it is busy, as long as it says", async () => {
		signedIn();
		const busy = { code: "kite_provider", message: "Busy.", retryAfter: 41 };
		fetch.mockResolvedValueOnce(json({ error: busy }, 503));
		fetch.mockImplementation(async () => answer());
		const notices = [];
		const reply = complete({
			system: "",
			messages: [{ role: "user", content: "hi" }],
			tools: [],
			onRetry: (_attempt, reason) => notices.push(reason),
		});
		await vi.advanceTimersByTimeAsync(40_000);
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(2000);
		expect((await reply).text).toBe("done");
		expect(notices).toEqual(["Kite Cloud is busy, free again in 41 s"]);
	});

	it("is waited for in Ask mode, and Stop ends the wait", async () => {
		signedIn();
		fetch.mockImplementation(async () => gateway());
		const stop = new AbortController();
		const failed = chat({
			messages: [{ role: "user", content: "hi" }],
			signal: stop.signal,
			onToken() {},
		}).catch((error) => error.name);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(fetch).toHaveBeenCalledTimes(3);
		stop.abort();
		expect(await failed).toBe("AbortError");
		// Stop also ends the request on the server.
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
		expect(fetch.mock.calls[3][0]).toBe("https://cloud.example/v1/chat/stop");
	});

	it("never shows a gateway's HTML as the error", () => {
		const page = "<!DOCTYPE html><title>502</title>";
		expect(friendlyError(502, page, { cloud: true })).toBe(
			"Kite Cloud is not available right now (502).",
		);
		expect(friendlyError(502, page, { name: "OpenAI" })).toBe(
			"502: Request failed",
		);
	});
});
