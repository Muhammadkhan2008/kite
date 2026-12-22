// @vitest-environment happy-dom
import tag from "html-tag-js";
import spinner from "res/tail-spin.svg?raw";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("lib/restoreTheme", () => ({ default: () => {} }));
vi.mock("lib/actionStack", () => ({
	default: {
		push: () => {},
		remove: () => {},
		freeze: () => {},
		unfreeze: () => {},
	},
}));

globalThis.tag = tag;
globalThis.app = document.body;
globalThis.strings = { cancel: "cancel" };
const { default: loader } = await import("dialogs/loader");

beforeEach(() => {
	document.body.className = "";
	document.body.replaceChildren();
	vi.useFakeTimers();
});

it("turns the circle with CSS: moving parts inside the picture cost half a processor", () => {
	expect(spinner).not.toMatch(/<animate/);
	expect(spinner).toContain('class="tail-spin"');
});

it("stops the circle in the title when it is no longer shown", () => {
	loader.showTitleLoader();
	vi.advanceTimersByTime(1);
	expect(document.body.classList.contains("title-loading")).toBe(true);
	loader.removeTitleLoader();
	vi.advanceTimersByTime(1);
	expect(document.body.classList.contains("title-loading-hide")).toBe(true);
	vi.advanceTimersByTime(1000);
	expect(document.body.className).toBe("");
});

it("keeps the circle when it is asked for again while it closes", () => {
	loader.showTitleLoader();
	vi.advanceTimersByTime(1);
	loader.removeTitleLoader();
	vi.advanceTimersByTime(50);
	loader.showTitleLoader();
	vi.advanceTimersByTime(1000);
	expect(document.body.className).toBe("title-loading");
});
