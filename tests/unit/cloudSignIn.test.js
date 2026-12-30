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
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn(async () => true) }));
vi.mock("builtins/editorUtils", () => ({ copyText: vi.fn() }));

globalThis.tag = (await import("html-tag-js")).default;
const { default: cloudStore } = await import("ai/cloudStore");
const { default: aiConfig } = await import("ai/config");
const { default: cloudAccount } = await import("pages/cloudPlans/account");

const STATUS = {
	ok: true,
	plan: { name: "Free", dailyRequests: 150, dailyTokens: 200000 },
	models: [{ id: "big" }],
	signIn: ["clerk"],
	signupsOpen: true,
};
const CODE = {
	deviceCode: "device",
	userCode: "ABCD-EFGH",
	verificationUri: "https://cloud.example/signin?code=ABCD-EFGH",
	interval: 1,
	expiresIn: 600,
	method: "clerk",
};
/** What the server answers per path: a value, or a function. */
let answers;
let $page;

beforeEach(() => {
	vi.useFakeTimers();
	localStorage.clear();
	cloudStore.forgetSession();
	values.ai = { cloudUrl: "https://cloud.example", provider: "openai" };
	answers = {
		"/v1/status": STATUS,
		"/v1/auth/device": CODE,
		"/v1/auth/token": { pending: true },
		"/v1/me": {
			user: { login: "founder" },
			plan: STATUS.plan,
			models: STATUS.models,
			usage: {
				requests: 1,
				limitRequests: 150,
				tokens: 10,
				limitTokens: 200000,
				resetAt: "2027-01-01T00:00:00Z",
			},
			recent: [],
		},
		"/v1/signout": {},
	};
	vi.stubGlobal("fetch", async (url, { signal } = {}) => {
		const answer = answers[new URL(url).pathname];
		const stopped = new Promise((_, reject) => {
			signal?.addEventListener("abort", () => reject(signal.reason));
		});
		const data =
			typeof answer === "function"
				? await Promise.race([answer(), stopped])
				: answer;
		return Response.json(data);
	});
	vi.stubGlobal("system", { openInBrowser: vi.fn() });
});
afterEach(() => {
	// A sign-in that still waits would hear the next test's events.
	button("Cancel")?.click();
	vi.useRealTimers();
});

describe("signing in to Kite Cloud", () => {
	it("offers it at once, while the server is still asleep", async () => {
		answers["/v1/status"] = () => new Promise(() => {});
		$page = cloudAccount();
		expect(button("Sign in or create account")).toBeTruthy();
		await vi.advanceTimersByTimeAsync(4000);
		expect($page.textContent).toContain("Kite Cloud is starting");
		expect(button("Sign in or create account")).toBeTruthy();
	});

	it("offers it when the server has no model yet, and says so", async () => {
		answers["/v1/status"] = { ...STATUS, ok: false, models: [] };
		$page = cloudAccount();
		await vi.advanceTimersByTimeAsync(0);
		expect($page.textContent).toContain("Kite Cloud is being set up");
		expect(button("Sign in or create account")).toBeTruthy();
	});

	it("offers it when the status cannot be loaded", async () => {
		answers["/v1/status"] = () => Promise.reject(new TypeError("offline"));
		$page = cloudAccount();
		await vi.advanceTimersByTimeAsync(0);
		expect($page.textContent).toContain("could not be reached");
		expect(button("Sign in or create account")).toBeTruthy();
	});

	it("loads again by itself when the internet is back", async () => {
		const status = vi.fn(() => {
			throw new TypeError("Failed to fetch");
		});
		answers["/v1/status"] = status;
		$page = cloudAccount();
		document.body.append($page);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(button("Try again")).toBeTruthy();

		answers["/v1/status"] = STATUS;
		window.dispatchEvent(new Event("online"));
		await vi.advanceTimersByTimeAsync(0);
		expect(button("Try again")).toBeFalsy();
		expect($page.textContent).toContain("Free");

		// Everything is there, or the page is closed: no more requests.
		answers["/v1/status"] = status.mockClear();
		window.dispatchEvent(new Event("online"));
		$page.remove();
		window.dispatchEvent(new Event("online"));
		expect(status).not.toHaveBeenCalled();
	});

	it("starts by itself when a Sign in button opened the page", async () => {
		await openSignIn();
		expect($page.textContent).toContain("ABCD-EFGH");
		button("Open sign-in page").click();
		expect(system.openInBrowser).toHaveBeenCalledWith(CODE.verificationUri);
	});

	it("asks again when the user is back and the last request hangs", async () => {
		const asked = vi.fn(() => ({ token: "t", user: { login: "founder" } }));
		asked.mockReturnValueOnce(new Promise(() => {}));
		answers["/v1/auth/token"] = asked;
		await openSignIn();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(asked).toHaveBeenCalledTimes(1);
		document.dispatchEvent(new Event("resume"));
		await vi.advanceTimersByTimeAsync(3100);
		expect(asked).toHaveBeenCalledTimes(2);
		expect($page.textContent).toContain("founder");
	});

	it("keeps the answer that is on its way when the user is back", async () => {
		let answer;
		const asked = vi.fn(() => new Promise((resolve) => (answer = resolve)));
		answers["/v1/auth/token"] = asked;
		await openSignIn();
		await vi.advanceTimersByTimeAsync(1000);
		document.dispatchEvent(new Event("resume"));
		await vi.advanceTimersByTimeAsync(500);
		answer({ token: "t", user: { login: "founder" } });
		await vi.advanceTimersByTimeAsync(10);
		expect(asked).toHaveBeenCalledTimes(1);
		expect($page.textContent).toContain("founder");
	});

	it("keeps the code on the page when the status arrives later", async () => {
		let arrive;
		answers["/v1/status"] = () =>
			new Promise((resolve) => {
				arrive = () => resolve(STATUS);
			});
		await openSignIn();
		expect($page.textContent).toContain("ABCD-EFGH");
		arrive();
		await vi.advanceTimersByTimeAsync(0);
		expect($page.textContent).toContain("150 requests");
		expect($page.textContent).toContain("ABCD-EFGH");
	});

	it("shows the account and uses Kite Cloud when no key was set up", async () => {
		await openSignIn();
		await approve();
		expect($page.textContent).toContain("founder");
		expect($page.textContent).not.toContain("ABCD-EFGH");
		expect(values.ai.provider).toBe("kite-cloud");
	});

	it("does not move the agent to a server without a model", async () => {
		answers["/v1/status"] = { ...STATUS, ok: false, models: [] };
		await openSignIn();
		await approve();
		expect($page.textContent).toContain("founder");
		expect(values.ai.provider).toBe("openai");
		expect(button("Use Kite Cloud for the agent")).toBeFalsy();
	});

	it("can be cancelled and started again", async () => {
		await openSignIn();
		button("Cancel").click();
		await vi.advanceTimersByTimeAsync(0);
		expect($page.textContent).not.toContain("ABCD-EFGH");
		button("Sign in or create account").click();
		await vi.advanceTimersByTimeAsync(0);
		expect($page.textContent).toContain("ABCD-EFGH");
	});

	it("says why it did not work and offers another try", async () => {
		answers["/v1/auth/device"] = () => Promise.reject(new TypeError("offline"));
		await openSignIn();
		expect($page.textContent).toContain("could not be reached");
		expect(button("Sign in or create account").disabled).toBe(false);
	});

	it("goes back to the user's own provider after signing out", async () => {
		values.ai.provider = "custom";
		values.ai.baseUrls = { custom: "https://free.example/v1" };
		await openSignIn();
		await approve();
		expect(values.ai.provider).toBe("custom");
		button("Use Kite Cloud for the agent").click();
		await vi.advanceTimersByTimeAsync(0);
		expect(values.ai.provider).toBe("kite-cloud");
		button("Sign out").click();
		await vi.advanceTimersByTimeAsync(0);
		expect(values.ai.provider).toBe("custom");
		expect(button("Sign in or create account")).toBeTruthy();
	});
});

describe("connected providers", () => {
	const ids = () => aiConfig.connected().map(({ id }) => id);

	it("counts a custom provider with an address, key or not", () => {
		values.ai = { provider: "custom", baseUrls: {} };
		expect(ids()).toEqual([]);
		expect(aiConfig.isReady()).toBe(false);
		values.ai.baseUrls = { custom: "https://free.example/v1" };
		expect(ids()).toEqual(["custom"]);
		expect(aiConfig.isReady()).toBe(true);
	});

	it("makes up no model for a server of one's own", () => {
		values.ai = {
			provider: "custom",
			baseUrls: { custom: "https://free.example/v1" },
		};
		expect(aiConfig.activeModel()).toBe("");
		expect(aiConfig.needsModel()).toBe(true);
		values.ai.models = { custom: "small" };
		expect(aiConfig.needsModel()).toBe(false);
		values.ai = { provider: "openrouter" };
		expect(aiConfig.needsModel()).toBe(false);
		values.ai = { provider: "kite-cloud" };
		expect(aiConfig.needsModel()).toBe(false);
	});

	it("counts keys of providers that are not in use", () => {
		values.ai = { provider: "ollama" };
		aiConfig.setKey("groq", "k");
		expect(ids()).toEqual(["groq", "ollama"]);
		aiConfig.setKey("groq", "");
	});
});

async function openSignIn() {
	$page = cloudAccount({ signIn: true });
	await vi.advanceTimersByTimeAsync(0);
}

async function approve() {
	answers["/v1/auth/token"] = { token: "t", user: { login: "founder" } };
	await vi.advanceTimersByTimeAsync(1000);
}

function button(label) {
	return [...$page.querySelectorAll("button")].find(
		(item) => item.textContent.trim() === label,
	);
}
