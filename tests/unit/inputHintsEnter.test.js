// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import strings from "../../src/lang/en-us.json";

createRequire(import.meta.url)("html-tag-js/polyfill");
vi.mock("dompurify", () => ({ default: { sanitize: (html) => html } }));

let inputhints;
let $input;

beforeEach(async () => {
	vi.useFakeTimers();
	vi.stubGlobal("tag", tag);
	vi.stubGlobal("strings", strings);
	vi.stubGlobal("app", document.body);
	Element.prototype.scrollIntoView ??= () => {};
	({ default: inputhints } = await import("components/inputhints"));
	$input = document.createElement("input");
	document.body.append($input);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

function type(text) {
	$input.value = text;
	$input.dispatchEvent(new Event("input"));
}

function pressEnter() {
	const event = new KeyboardEvent("keypress", {
		key: "Enter",
		cancelable: true,
	});
	$input.dispatchEvent(event);
	return event;
}

it("Enter right after typing takes what was typed for", () => {
	const chosen = vi.fn();
	inputhints($input, ["delete file", "find", "format"], chosen).open();
	type("format");
	pressEnter();
	expect(chosen.mock.calls).toEqual([["format"]]);
});

it("Enter waits for a list that is still being made", async () => {
	const chosen = vi.fn();
	const answers = [];
	const provider = vi.fn((setHints) => answers.push(setHints));
	inputhints($input, provider, chosen, { dynamic: true }).open();
	pressEnter();
	expect(chosen).not.toHaveBeenCalled();
	answers[0](["a.js", "b.js"]);
	expect(chosen).toHaveBeenCalledExactlyOnceWith("a.js");

	chosen.mockClear();
	type("b.");
	pressEnter();
	await vi.advanceTimersByTimeAsync(130);
	expect(chosen).not.toHaveBeenCalled();
	answers[1](["b.js"]);
	await vi.advanceTimersByTimeAsync(400);
	expect(chosen).toHaveBeenCalledExactlyOnceWith("b.js");
});

it("a new letter takes the Enter back", async () => {
	const chosen = vi.fn();
	const answers = [];
	const provider = vi.fn((setHints) => answers.push(setHints));
	inputhints($input, provider, chosen, { dynamic: true }).open();
	answers[0](["a.js"]);
	type("b");
	pressEnter();
	type("bc");
	await vi.advanceTimersByTimeAsync(130);
	answers.at(-1)(["bc.js"]);
	await vi.advanceTimersByTimeAsync(400);
	expect(chosen).not.toHaveBeenCalled();
	pressEnter();
	expect(chosen).toHaveBeenCalledExactlyOnceWith("bc.js");
});

it("Enter without a match chooses nothing and keeps the text", () => {
	const chosen = vi.fn();
	inputhints($input, ["utf-8"]).open();
	type("my own");
	const event = pressEnter();
	expect($input.value).toBe("my own");
	// The form that the field is in may have it.
	expect(event.defaultPrevented).toBe(false);

	inputhints($input, ["utf-8"], chosen).open();
	type("nothing");
	pressEnter();
	expect(chosen).not.toHaveBeenCalled();
});
