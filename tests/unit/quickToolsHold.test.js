// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { act, changes, footer } = vi.hoisted(() => ({
	act: vi.fn(),
	changes: {},
	footer: {},
}));

vi.mock("handlers/quickTools", () => ({
	default: act,
	cancelQuickToolsModifierInput: vi.fn(),
	key: { on: vi.fn() },
}));
vi.mock("components/quickTools", () => ({ default: footer }));
vi.mock("components/quickTools/items", () => ({ description: (id) => id }));
vi.mock("components/cursorController", () => ({
	default: class {
		mount() {}
	},
}));
vi.mock("components/tooltip", () => ({
	hideTooltip: vi.fn(),
	showTooltip: vi.fn(),
}));
vi.mock("cm/editorReadOnly", () => ({ focusEditorIfEditable: vi.fn() }));
vi.mock("lib/config", () => ({ default: {} }));
vi.mock("lib/editorFile", () => ({ syncQuickToolsVisibility: vi.fn() }));
vi.mock("lib/quickToolsOverlays", () => ({ watchQuickToolsOverlays: vi.fn() }));
vi.mock("lib/quickToolsAdapter", () => ({
	default: {
		has: () => false,
		subscribe: vi.fn(),
		capture: vi.fn(),
		discardCapture: vi.fn(),
	},
}));
vi.mock("lib/settings", () => ({
	default: {
		value: { touchMoveThreshold: 5 },
		QUICKTOOLS_TRIGGER_MODE_CLICK: "click",
		on: (event, listener) => {
			changes[event] = listener;
		},
	},
}));

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("root", document.body);
	vi.stubGlobal("editorManager", { activeFile: {}, on: vi.fn() });
	act.mockReset();
});

afterEach(() => {
	document.dispatchEvent(new Event("touchcancel"));
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetModules();
	document.body.replaceChildren();
});

/** Starts the shortcut bar in one mode, and changes it as the settings do. */
async function start(mode, then) {
	const $footer = document.createElement("footer");
	$footer.innerHTML = `
		<div><button data-id="left" data-action="key" data-value="37" data-repeat="true"></button>
		<button data-id="save" data-action="command" data-value="saveFile"></button></div>
		<div id="search_row1"><button data-id="next" data-action="search-next"></button></div>`;
	Object.assign(footer, {
		$footer,
		$row1: $footer.children[0],
		$row2: null,
		$input: document.createElement("input"),
		$toggler: document.createElement("span"),
	});
	const { default: settings } = await import("lib/settings");
	settings.value.quickToolsTriggerMode = mode;
	const { default: init } = await import("handlers/quickToolsInit");
	init();
	if (then) changes["update:quickToolsTriggerMode"](then);
	return (id) => $footer.querySelector(`[data-id="${id}"]`);
}

const send = ($el, type, init) =>
	$el.dispatchEvent(
		Object.assign(new Event(type, { bubbles: true, cancelable: true }), init),
	);

it.each([
	["click", undefined],
	["touch", "click"],
])("a held button stops when the finger is lifted (%s, then %s)", async (...modes) => {
	const button = await start(...modes);
	send(button("left"), "contextmenu");
	await vi.advanceTimersByTimeAsync(1200);
	expect(act.mock.calls.length).toBeGreaterThan(3);
	expect(act.mock.calls.length).toBeLessThan(8);
	// Android sends no click after a long press.
	send(button("left"), "touchend");
	const count = act.mock.calls.length;
	await vi.advanceTimersByTimeAsync(3000);
	expect(act).toHaveBeenCalledTimes(count);
	send(button("left"), "click");
	expect(act).toHaveBeenCalledTimes(count + 1);
});

it("a held button that does not repeat does nothing", async () => {
	const button = await start("click");
	send(button("save"), "contextmenu");
	await vi.advanceTimersByTimeAsync(2000);
	expect(act).not.toHaveBeenCalled();
});

it("only the new mode acts after the setting was changed", async () => {
	const button = await start("click", "touch");
	send(button("save"), "contextmenu");
	send(button("save"), "click");
	await vi.advanceTimersByTimeAsync(1000);
	expect(act).not.toHaveBeenCalled();
});

it("works with Enter and Space from a keyboard, and leaves Tab alone", async () => {
	const button = await start("touch");
	send(button("save"), "keydown", { key: "Enter" });
	send(button("save"), "keydown", { key: "Enter", repeat: true });
	send(button("save"), "keydown", { key: " " });
	expect(act.mock.calls).toEqual([
		["command", "saveFile"],
		["command", "saveFile"],
	]);
	const tab = new KeyboardEvent("keydown", {
		key: "Tab",
		cancelable: true,
		bubbles: true,
	});
	button("save").dispatchEvent(tab);
	expect(tab.defaultPrevented).toBe(false);
});

it("a finger that slides over the search bar causes no error", async () => {
	const button = await start("touch");
	const errors = [];
	window.addEventListener("error", (e) => errors.push(e.message));
	send(button("next"), "touchstart");
	for (const clientX of [100, 60, 20])
		send(button("next"), "touchmove", { touches: [{ clientX }] });
	expect(errors).toEqual([]);
});
