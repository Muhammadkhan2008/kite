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
import memoryStore from "../../cloud/src/memoryStore.js";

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
vi.stubGlobal("system", { openInBrowser: vi.fn() });

globalThis.tag = (await import("html-tag-js")).default;
const { default: cloud } = await import("ai/cloud");
const { default: cloudStore } = await import("ai/cloudStore");
const { default: cloudNotice } = await import("ai/cloudNotice");
const { default: cloudAccount } = await import("pages/cloudPlans/account");
const { copyText } = await import("builtins/editorUtils");
const { default: complete } = await import("agent/adapters");
const { default: chat } = await import("ai/client");

const PLAN = {
	name: "Pro",
	dailyRequests: 9,
	dailyTokens: 9000,
	maxOutputTokens: 512,
	note: "For testers",
};
const messages = [{ role: "user", content: "x" }];
const realFetch = globalThis.fetch;
let server;
let address;
let store;
let answer;
/** Model requests that reached the provider. */
let sent;
/** Every request the app made: "METHOD /path". */
let calls;
let skipped = 0;

beforeAll(async () => {
	store = memoryStore();
	const provider = {
		name: "A",
		baseUrl: "https://a.example/v1",
		models: [
			{ id: "big", upstream: "big" },
			{ id: "small", upstream: "small" },
		],
	};
	await store.saveProvider({
		...provider,
		id: "a",
		key: "k",
		keyHint: "",
		rpm: 0,
		concurrency: 0,
		dailyTokens: 0,
		priority: 1,
		enabled: true,
	});
	server = await startDevServer({
		port: 0,
		store,
		env: { GITHUB_CLIENT_ID: "client" },
		now: () => Date.now() + skipped,
		fetch: fakeNetwork((body, init) => {
			sent.push(body);
			return answer(body, init);
		}),
	});
	address = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => server.close());

beforeEach(async () => {
	localStorage.clear();
	sent = [];
	calls = [];
	answer = () =>
		Response.json({
			choices: [{ message: { content: "hi" } }],
			usage: { prompt_tokens: 5, completion_tokens: 5 },
		});
	values.ai = { cloudUrl: address, provider: "kite-cloud" };
	await store.removeUser("gh-1");
	vi.stubGlobal("fetch", (url, init) => {
		calls.push(`${init?.method || "GET"} ${new URL(url).pathname}`);
		return realFetch(url, init);
	});
	await founderSaves({ maintenance: "", announcement: "", plans: [] });
});

describe("Kite Cloud notices and plans in the app", () => {
	it("shows maintenance once, without retrying, and says so in the panel", async () => {
		await signIn();
		await founderSaves({ maintenance: "Back at 6 pm." });
		calls = [];
		const onRetry = vi.fn();
		const error = await complete({
			system: "",
			messages,
			tools: [],
			onRetry,
		}).catch((failure) => failure);
		expect(error).toMatchObject({
			message: "Back at 6 pm.",
			code: "kite_maintenance",
		});
		expect(onRetry).not.toHaveBeenCalled();
		expect(calls).toEqual(["POST /v1/chat/completions"]);

		const notice = cloudNotice();
		await notice.refresh();
		expect(notice.$el.textContent).toContain("Kite Cloud is paused");
		expect(notice.$el.textContent).toContain("Back at 6 pm.");
		notice.dispose();
	});

	it("shows an announcement until it is dismissed, and a new one again", async () => {
		await signIn();
		await founderSaves({ announcement: "New model today" });
		const notice = cloudNotice();
		await notice.refresh();
		expect(notice.$el.textContent).toContain("New model today");
		notice.$el.querySelector("button").click();
		expect(notice.$el.textContent).toBe("");
		await founderSaves({ announcement: "Faster answers" });
		await cloud.refresh();
		expect(notice.$el.textContent).toContain("Faster answers");
		notice.dispose();
	});

	it("contacts no server for someone on their own key", async () => {
		values.ai = { ...values.ai, provider: "openai" };
		const notice = cloudNotice();
		await notice.refresh();
		expect(calls).toEqual([]);
		notice.dispose();
	});

	it("asks for a model on the user's plan and shows what is left", async () => {
		await founderSaves({ plans: [{ ...PLAN, id: "pro", models: ["small"] }] });
		await signIn();
		expect(cloud.chosenModel()).toBe("big");
		await store.updateUser("gh-1", { plan: "pro" });
		await cloud.me();
		expect(cloud.models().map((model) => model.id)).toEqual(["small"]);
		expect(cloud.chosenModel("big")).toBe("small");
		expect(cloud.requestsLeft()).toBe(9);
		await complete({ system: "", messages, tools: [] });
		await chat({ messages });
		expect(sent.map((body) => body.model)).toEqual(["small", "small"]);
		await vi.waitFor(() => expect(cloud.requestsLeft()).toBe(7));
	});

	it("says nothing is left when the day's tokens are used up", async () => {
		await signIn();
		await cloud.me();
		cloud.noteUsage("2/10", "100/1000");
		expect(cloud.requestsLeft()).toBe(8);
		// Two more like these fit into the last 500, not the eight that are left.
		cloud.noteUsage("2/10", "500/1000");
		expect(cloud.requestsLeft()).toBe(2);
		cloud.noteUsage("3/10", "1000/1000");
		expect(cloud.requestsLeft()).toBe(0);
	});

	it("counts one request when the connection drops before the answer", async () => {
		await signIn();
		let drops = 1;
		vi.stubGlobal("fetch", async (url, init) => {
			const response = await realFetch(url, init);
			if (String(url).endsWith("/completions") && drops-- > 0) {
				throw new TypeError("Failed to fetch");
			}
			return response;
		});
		const reply = await complete({ system: "", messages, tools: [] });
		expect(reply.text).toBe("hi");
		expect(sent).toHaveLength(1);
		expect((await cloud.me()).usage.requests).toBe(1);
	});

	it("ends the request on the server when the user taps Stop", async () => {
		await signIn();
		let aborted = false;
		answer = (_, init) =>
			new Promise((_resolve, reject) => {
				init.signal.addEventListener("abort", () => {
					aborted = true;
					reject(new Error("aborted"));
				});
			});
		const stop = new AbortController();
		const running = complete({
			system: "",
			messages,
			tools: [],
			signal: stop.signal,
		}).catch((error) => error);
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		stop.abort();
		expect((await running).name).toBe("AbortError");
		await vi.waitFor(() => expect(aborted).toBe(true));
		expect((await cloud.me()).usage.requests).toBe(0);
	});

	it("never sends the session to another server address", async () => {
		await signIn();
		expect(cloud.session()).not.toBe(null);
		values.ai = { ...values.ai, cloudUrl: "https://other.example" };
		expect(cloud.session()).toBe(null);
		await expect(cloud.me()).rejects.toThrow(/Sign in/);
		expect(calls.filter((call) => call.endsWith("/v1/me"))).toHaveLength(1);
	});

	it("asks for a bigger plan by email, with the account and its plan", async () => {
		await signIn();
		let $page = cloudAccount();
		await vi.waitFor(() => expect($page.textContent).toContain("Sign out"));
		expect($page.querySelector(".cloud-upgrade")).toBe(null);

		await founderSaves({ upgradeEmail: "plans@kite.example" });
		$page = cloudAccount();
		await vi.waitFor(() => expect($page.textContent).toContain("Sign out"));
		const $upgrade = $page.querySelector(".cloud-upgrade");
		expect($upgrade.textContent).toContain("plans@kite.example");
		const [ask, copy] = $upgrade.querySelectorAll("button");
		ask.click();
		const mail = new URL(system.openInBrowser.mock.lastCall[0]);
		expect(mail.protocol + mail.pathname).toBe("mailto:plans@kite.example");
		expect(mail.searchParams.get("subject")).toBe("Kite Cloud plan");
		expect(mail.searchParams.get("body")).toMatch(
			/Account: kite-tester\r\nPlan now: /,
		);
		copy.click();
		expect(copyText).toHaveBeenCalledWith("plans@kite.example");
		await founderSaves({ upgradeEmail: "" });
	});

	it("keeps the account reachable while Kite Cloud is paused", async () => {
		await signIn();
		await founderSaves({
			maintenance: "Back at 6 pm.",
			announcement: "New model today",
			planNote: "Free while testing",
		});
		const $page = cloudAccount();
		await vi.waitFor(() => expect($page.textContent).toContain("Sign out"));
		for (const text of [
			"Back at 6 pm.",
			"New model today",
			"Free while testing",
			"Paused",
			"kite-tester",
			"Delete account and data",
			"Requests today",
		]) {
			expect($page.textContent).toContain(text);
		}
		await founderSaves({ planNote: "" });
	});

	it("lets a blocked user see why, sign out and delete the account", async () => {
		await signIn();
		await store.updateUser("gh-1", { blocked: true });
		const error = await chat({ messages }).catch((failure) => failure);
		expect(error).toMatchObject({ code: "kite_blocked" });
		expect(error.message).not.toMatch(/API key \(403/);
		const $page = cloudAccount();
		await vi.waitFor(() => expect($page.textContent).toContain("is blocked"));
		button($page, "Delete account and data").click();
		await vi.waitFor(() => expect(cloud.session()).toBe(null));
		expect(await store.getUser("gh-1")).toBe(null);
	});
});

/** What the founder saves on the admin page; the server caches it 5 s. */
async function founderSaves(changes) {
	await store.saveSettings(changes);
	skipped += 6000;
}

/** Signs in without the app's pauses between polls (see kiteCloud.test). */
async function signIn() {
	const { deviceCode } = await cloud.startSignIn();
	const post = () =>
		realFetch(`${cloud.url()}/v1/auth/token`, {
			method: "POST",
			body: JSON.stringify({ deviceCode }),
		}).then((response) => response.json());
	let data = await post();
	while (data.pending) data = await post();
	cloudStore.saveSession({
		token: data.token,
		login: data.user.login,
		server: cloud.url(),
	});
	await cloud.refresh();
}

function button($el, label) {
	return [...$el.querySelectorAll("button")].find(
		(item) => item.textContent.trim() === label,
	);
}
