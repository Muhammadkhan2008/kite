// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import strings from "../../src/lang/en-us.json";

createRequire(import.meta.url)("html-tag-js/polyfill");
vi.mock("dompurify", () => ({ default: { sanitize: (html) => html } }));
vi.mock("lib/restoreTheme", () => ({ default: vi.fn() }));
vi.mock("lib/fileIcons", () => ({ default: { icon: () => "" } }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));

let alert;
let dialog;
let select;
let multiPrompt;
let stack;

beforeEach(async () => {
	vi.useFakeTimers();
	vi.resetModules();
	vi.stubGlobal("tag", tag);
	vi.stubGlobal("strings", strings);
	vi.stubGlobal("app", document.body);
	vi.stubGlobal("system", { setInputType: vi.fn() });
	({ default: alert } = await import("dialogs/alert"));
	({ default: dialog } = await import("dialogs/dialog"));
	({ default: select } = await import("dialogs/select"));
	({ default: multiPrompt } = await import("dialogs/multiPrompt"));
	({ default: stack } = await import("lib/actionStack"));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

const shown = () =>
	[...document.querySelectorAll(".prompt:not(.hide)")].map(
		($dialog) =>
			($dialog.querySelector(".message") || $dialog.querySelector(".title"))
				.textContent,
	);
const button = (text) =>
	[...document.querySelectorAll(".prompt:not(.hide) button")]
		.reverse()
		.find(($button) => $button.textContent.trim() === text);

it("the Back key closes the message that is still open", () => {
	const closed = [];
	alert("First", "one", () => closed.push("one"));
	alert("Second", "two", () => closed.push("two"));
	const ok = button(strings.ok);
	ok.click();
	ok.click();
	expect(shown()).toEqual(["one"]);
	stack.pop();
	expect(shown()).toEqual([]);
	expect(closed).toEqual(["two", "one"]);
	expect(stack.length).toBe(0);
	vi.advanceTimersByTime(400);
	expect(document.querySelector(".prompt, .mask")).toBeNull();
});

it("the Back key closes the list that is still open", async () => {
	const below = select("Below", ["a"]);
	const above = select("Above", ["b"]);
	[...document.querySelectorAll(".prompt.select")]
		.at(-1)
		.querySelector("li, .tile")
		.click();
	expect(await above).toBe("b");
	stack.pop();
	expect(await below).toBeUndefined();
	expect(shown()).toEqual([]);
	expect(stack.length).toBe(0);
});

it("a box is closed once, and only when its waiting time is over", () => {
	const closed = [];
	dialog("Below", "one").onhide(() => closed.push("one"));
	dialog("Above", "two")
		.wait(2000)
		.onhide(() => closed.push("two"));
	vi.advanceTimersByTime(10);
	const $mask = document.body.lastElementChild;
	$mask.click();
	expect(closed).toEqual([]);
	vi.advanceTimersByTime(2100);
	$mask.click();
	$mask.click();
	expect(shown()).toEqual(["one"]);
	stack.pop();
	expect(shown()).toEqual([]);
	expect(closed).toEqual(["two", "one"]);
	expect(stack.length).toBe(0);
	vi.advanceTimersByTime(400);
	expect(document.querySelector(".prompt, .mask")).toBeNull();
});

it("a row with an empty checkbox can be tapped", async () => {
	const answer = select("Options", [["wrap", "Wrap", "", true, "", false]]);
	const $row = document.querySelector(".prompt.select .tile");
	expect($row.classList.contains("disabled")).toBe(false);
	$row.click();
	expect(await answer).toBe("wrap");
});

it("OK stays off while any of the fields is wrong", async () => {
	const answer = multiPrompt("Server", [
		{ id: "port", value: "22", match: /^\d+$/ },
		{ id: "name", value: "box" },
	]);
	const type = (id, value) => {
		const $input = document.getElementById(id);
		$input.value = value;
		$input.oninput();
	};
	type("port", "abc");
	type("name", "home");
	expect(button(strings.ok).disabled).toBe(true);
	type("port", "2222");
	expect(button(strings.ok).disabled).toBe(false);
	button(strings.ok).click();
	expect(await answer).toEqual({ port: "2222", name: "home" });
});
