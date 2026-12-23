// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

createRequire(import.meta.url)("html-tag-js/polyfill");
const { page } = vi.hoisted(() => ({ page: {} }));
vi.mock("components/page", () => ({
	default: () => {
		page.$el = document.createElement("div");
		page.$el.header = document.createElement("header");
		Object.defineProperty(page.$el, "body", {
			set: ($body) => page.$el.append($body),
		});
		return page.$el;
	},
}));
vi.mock("components/searchbar", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));
vi.mock("lib/shellNames", () => ({ default: new Map() }));

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("tag", tag);
	vi.stubGlobal("strings", {});
	vi.stubGlobal("app", document.body);
	vi.stubGlobal("Executor", {
		listAllProcesses: async () => [
			{ pid: "42", ppid: "1", command: "node server.js", memory: 10 },
		],
		listProcesses: async () => [],
		BackgroundExecutor: { listProcesses: async () => [] },
	});
});

afterEach(() => {
	page.$el.onhide();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

it("a row stays while the finger is on it", async () => {
	const { default: RunningProcesses } = await import(
		"pages/runningProcesses/runningProcesses"
	);
	RunningProcesses();
	await vi.advanceTimersByTimeAsync(10);
	const $list = document.getElementById("running-processes-list");
	const $row = $list.firstElementChild;
	expect($row.textContent).toContain("server.js");

	const matches = $list.matches.bind($list);
	$list.matches = (selector) => selector === ":active" || matches(selector);
	await vi.advanceTimersByTimeAsync(3100);
	expect($list.firstElementChild).toBe($row);

	$list.matches = matches;
	await vi.advanceTimersByTimeAsync(3100);
	expect($list.firstElementChild).not.toBe($row);
});
