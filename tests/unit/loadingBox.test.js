// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
let box;
const PROJECT = "typescript-progress-1";
const OTHER = "typescript-progress-2";
const words = () =>
	[...document.querySelectorAll("#lsp-status-bar:not(.hiding)")]
		.map((it) => it.querySelector(".lsp-status-message").textContent)
		.join();
const load = (id = PROJECT, message = "Reading") =>
	box.show({ id, message, title: "Loading shop", duration: false });

beforeEach(async () => {
	vi.useFakeTimers();
	vi.resetModules();
	document.body.innerHTML = "";
	box = (await import("components/lspStatusBar")).default;
});
afterEach(() => vi.useRealTimers());

describe("the box about a language server at work", () => {
	it("stays away when the work ends soon", () => {
		load();
		vi.advanceTimersByTime(1000);
		expect(words()).toBe("");
		box.hideById(PROJECT);
		vi.advanceTimersByTime(10000);
		expect(document.querySelector("#lsp-status-bar")).toBe(null);
	});

	it("comes with the newest words when it takes longer, and goes after it", () => {
		load();
		box.update({ id: PROJECT, message: "Scanned 40 folders" });
		vi.advanceTimersByTime(3000);
		expect(words()).toBe("Scanned 40 folders");
		box.hideById(PROJECT);
		vi.advanceTimersByTime(1000);
		expect(document.querySelector("#lsp-status-bar")).toBe(null);
	});

	it("shows work that starts while the box is closing", () => {
		load();
		vi.advanceTimersByTime(3000);
		box.hideById(PROJECT);
		vi.advanceTimersByTime(600);
		box.show({ message: "It stopped", type: "error" });
		vi.advanceTimersByTime(1000);
		expect(words()).toBe("It stopped");
	});

	it("leaves the message of someone else for its whole time", () => {
		load();
		box.show({ message: "It stopped", type: "error" });
		box.hideById(PROJECT);
		vi.advanceTimersByTime(4000);
		expect(words()).toBe("It stopped");
		vi.advanceTimersByTime(2000);
		expect(words()).toBe("");
	});

	it("goes back to the running work after a message", () => {
		load(OTHER, "Scanning");
		box.show({ message: "TypeScript 5", duration: 3000 });
		vi.advanceTimersByTime(2000);
		expect(words()).toBe("TypeScript 5");
		vi.advanceTimersByTime(2000);
		expect(words()).toBe("Scanning");
	});
});
