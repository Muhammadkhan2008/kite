// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

createRequire(import.meta.url)("html-tag-js/polyfill");
vi.mock("lib/platform", () => ({ default: {} }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));

let Contextmenu;
let stack;

beforeEach(async () => {
	vi.useFakeTimers();
	vi.stubGlobal("tag", tag);
	vi.stubGlobal("app", document.body);
	({ default: Contextmenu } = await import("components/contextmenu"));
	({ default: stack } = await import("lib/actionStack"));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

it("the tap that closes the menu does not reach what is below it", () => {
	const onhide = vi.fn();
	const menu = Contextmenu({ items: [["Run", "run"]], onhide });
	menu.show();
	const $mask = document.querySelector(".mask");
	$mask.dispatchEvent(new Event("touchstart", { bubbles: true }));
	vi.advanceTimersByTime(300);
	// A finger rests about this long. Without the mask the page gets the click.
	expect($mask.isConnected).toBe(true);
	$mask.dispatchEvent(new Event("touchend", { bubbles: true }));
	$mask.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
	$mask.click();
	expect(menu.classList.contains("hide")).toBe(true);
	vi.advanceTimersByTime(300);
	expect(document.querySelector(".mask, .context-menu")).toBeNull();
	expect(onhide).toHaveBeenCalledTimes(1);
	expect(stack.length).toBe(0);
});

it("a menu opened again right after it closed stays", () => {
	const menu = Contextmenu({ items: [["Run", "run"]] });
	menu.show();
	menu.hide();
	vi.advanceTimersByTime(50);
	menu.show();
	vi.advanceTimersByTime(300);
	expect(menu.isConnected).toBe(true);
	expect(stack.length).toBe(1);
	menu.hide();
	menu.hide();
	expect(stack.length).toBe(0);
});
