// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	pages: [],
	answers: [],
	values: { provider: "custom", baseUrls: {} },
	keys: {},
	isCloud: false,
}));

vi.mock("components/settingsPage", () => ({
	default: (title, items, callback) => {
		const page = { title, items, callback, open: false };
		page.show = () => {
			page.open = true;
		};
		page.onClose = (listener) => {
			page.closed = listener;
		};
		page.hide = () => {
			page.open = false;
			page.closed();
		};
		mocks.pages.push(page);
		return page;
	},
}));
vi.mock("dialogs/prompt", () => ({
	default: (...asked) => {
		mocks.asked = asked;
		return new Promise((resolve) => mocks.answers.push(resolve));
	},
}));
vi.mock("ai/config", () => ({
	default: {
		value: mocks.values,
		activeProvider: () => ({
			id: "custom",
			name: "Custom",
			cloud: mocks.isCloud,
			baseUrl: "https://your-endpoint.example/v1",
		}),
		activeModel: () => "model-name",
		tabModel: () => "small-model",
		activeBaseUrl: () => mocks.values.baseUrls.custom || "",
		hasKey: (id) => !!mocks.keys[id],
		getKey: (id) => mocks.keys[id],
		setKey: (id, key) => {
			mocks.keys[id] = key;
		},
		// A slow phone needs a while to write its settings.
		update: async (changes) => {
			await new Promise((resolve) => setTimeout(resolve, 1500));
			Object.assign(mocks.values, changes);
		},
	},
}));
vi.mock("ai/cloud", () => ({
	default: { isAvailable: () => false, session: () => null },
}));
vi.mock("ai/models", () => ({}));
vi.mock("ai/ollama", () => ({ default: {}, isLocal: () => false }));
vi.mock("ai/quirks", () => ({ forgetQuirks: vi.fn() }));
vi.mock("ai/testProvider", () => ({ default: vi.fn(), describeTest: vi.fn() }));
vi.mock("bridge/settings", () => ({
	bridgeItems: () => [],
	onBridgeItem: async () => false,
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("dialogs/loader", () => ({ default: {} }));
vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("pages/cloudPlans", () => ({ default: vi.fn() }));

import aiSettings from "settings/aiSettings";

const open = () => mocks.pages.filter((page) => page.open);
const info = (page, key) => page.items.find((item) => item.key === key).info;

describe("AI settings", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mocks.pages.length = 0;
		mocks.answers.length = 0;
	});

	it("stays one page when the next row is tapped before a change is saved", async () => {
		aiSettings();
		const [first] = mocks.pages;
		first.callback("baseUrl");
		await vi.advanceTimersByTimeAsync(0);
		mocks.answers.shift()("http://127.0.0.1:8791/v1");
		await vi.advanceTimersByTimeAsync(900);
		// The address is still being written; the page is the old one.
		first.callback("apiKey");
		await vi.advanceTimersByTimeAsync(2000);
		mocks.answers.shift()("secret-key-0123456789");
		await vi.advanceTimersByTimeAsync(2000);

		expect(open()).toHaveLength(1);
		expect(info(open()[0], "baseUrl")).toBe("http://127.0.0.1:8791/v1");
		expect(info(open()[0], "apiKey")).toMatch(/^Saved/);
	});

	it("hides a key, and takes an address without https and without an example to delete", async () => {
		mocks.values.baseUrls = {};
		aiSettings();
		mocks.pages[0].callback("apiKey");
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.asked[2]).toBe("password");
		mocks.answers.shift()(null);
		await vi.advanceTimersByTimeAsync(0);
		mocks.pages[0].callback("baseUrl");
		await vi.advanceTimersByTimeAsync(0);
		const [, value, type, options] = mocks.asked;
		// The browser refuses "slexer.in/v1" in a field of type "url".
		expect([value, type]).toEqual(["", "text"]);
		expect(options.placeholder).toBe("https://your-endpoint.example/v1");
	});

	it("stays closed when the user leaves before a change is saved", async () => {
		aiSettings();
		const [first] = mocks.pages;
		first.callback("provider", "openai");
		first.hide();
		await vi.advanceTimersByTimeAsync(2000);
		expect(open()).toHaveLength(0);
	});

	it("shows the account of Kite Cloud next to the provider that needs it", () => {
		const place = () => {
			aiSettings();
			const { items } = mocks.pages.at(-1);
			const row = items.findIndex(({ key }) => key === "cloud");
			return [items[row - 1].key, items[row].category];
		};
		expect(place()).toEqual(["systemPrompt", "Cloud"]);
		mocks.isCloud = true;
		expect(place()).toEqual(["provider", "Bring your own key"]);
		mocks.isCloud = false;
	});

	it("is not there twice when it is opened again", () => {
		aiSettings();
		aiSettings();
		expect(open()).toHaveLength(1);
	});
});
