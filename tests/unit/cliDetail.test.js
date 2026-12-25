// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
const state = vi.hoisted(() => ({ busy: "", ready: false }));
vi.mock("ai/providers", () => ({ getProvider: (id) => ({ name: id }) }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));
vi.mock("components/page", () => ({
	default: () => {
		const page = document.createElement("div");
		page.hide = () => page.onhide();
		Object.defineProperty(page, "body", {
			set: ($body) => page.replaceChildren($body),
		});
		return page;
	},
}));
vi.mock("agentCli/runner", () => ({
	default: {
		isInstalled: () => state.ready,
		onChange: () => () => {},
		verify: async () => {},
	},
}));
const { default: cliDetail } = await import("agentCli/detail");
const CLI = { id: "codex", name: "Codex", providers: ["openai"], npm: "x" };
const actions = { install: vi.fn(), busy: () => state.busy };
let page;
const buttons = () => [...page.querySelectorAll(".cli-detail-btn")];
const labels = () => buttons().map((it) => it.textContent.trim());

beforeEach(async () => {
	vi.useFakeTimers();
	Object.assign(state, { busy: "", ready: false });
	globalThis.app = document.body;
	page = cliDetail(CLI, actions);
	await vi.advanceTimersByTimeAsync(0);
});
afterEach(() => {
	page.hide();
	vi.useRealTimers();
});

it("keeps its button under the finger", () => {
	const [install] = buttons();
	expect(labels()).toEqual(["Install"]);
	vi.advanceTimersByTime(5000);
	expect(install.isConnected).toBe(true);
	install.click();
	expect(actions.install).toHaveBeenCalledOnce();
});

it("shows how the installation goes on, and what can be done after it", () => {
	const status = () => page.querySelector(".cli-detail-status").textContent;
	state.busy = "Downloading";
	vi.advanceTimersByTime(700);
	expect(labels()).toEqual(["Installing…"]);
	state.busy = "Unpacking";
	vi.advanceTimersByTime(700);
	expect(status()).toBe("Unpacking");
	Object.assign(state, { busy: "", ready: true });
	vi.advanceTimersByTime(700);
	expect(labels()).toEqual(["Chat in sidebar", "Run in terminal", "Uninstall"]);
	expect(status()).toBe("Installed in Alpine");
});
