// @vitest-environment happy-dom
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { Terminal } from "@xterm/xterm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
const openAgent = vi.hoisted(() => vi.fn());
vi.mock("ai/chatPanel", () => ({ openAgent }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("lib/platform", () => ({ default: {} }));
vi.mock("utils/haptic", () => ({ default: vi.fn() }));
globalThis.strings = { copy: "Copy", paste: "Paste", more: "More" };
const { default: TouchSelection } = await import(
	"components/terminal/terminalTouchSelection"
);

const CELL = 10;
let terminal;
let selection;
let selected;
let listeners;

/** A terminal with a real buffer, and a pretend screen of 40 × 10 cells. */
beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
	window.innerWidth = 400;
	const real = new Terminal({ cols: 40, rows: 10, allowProposedApi: true });
	real.loadAddon(new Unicode11Addon());
	real.unicode.activeVersion = "11";
	const element = document.createElement("div");
	element.getBoundingClientRect = () => ({
		left: 0,
		top: 0,
		width: 400,
		height: 100,
	});
	document.body.append(element);
	selected = "";
	listeners = new Set();
	const listen = (listener) => {
		listeners.add(listener);
		return { dispose: () => listeners.delete(listener) };
	};
	terminal = {
		element,
		cols: 40,
		rows: 10,
		options: { fontSize: 12 },
		buffer: real.buffer,
		async write(text) {
			real.write(text);
			await vi.advanceTimersByTimeAsync(50);
		},
		_core: {
			_renderService: {
				dimensions: { css: { cell: { width: CELL, height: CELL } } },
			},
		},
		onSelectionChange: listen,
		onScroll: listen,
		onResize: listen,
		focus() {},
		clearSelection: () => {
			selected = "";
		},
		getSelection: () => selected,
		hasSelection: () => !!selected,
		select(column, row, length) {
			const line = real.buffer.active.getLine(row);
			selected = line.translateToString(false, column, column + length);
		},
	};
	selection = new TouchSelection(terminal, element, {});
});

afterEach(() => {
	selection.destroy();
	vi.useRealTimers();
	document.body.innerHTML = "";
});

function touch(target, type, column, row = 0) {
	const event = new Event(type, { bubbles: true, cancelable: true });
	const at = { clientX: column * CELL + 5, clientY: row * CELL + 5 };
	event.touches = /end|cancel/.test(type) ? [] : [at];
	target.dispatchEvent(event);
}

async function hold(column, row = 0) {
	touch(terminal.element, "touchstart", column, row);
	await vi.advanceTimersByTimeAsync(500);
	touch(terminal.element, "touchend", column, row);
	await vi.advanceTimersByTimeAsync(1500);
}

describe("a long press", () => {
	it("selects the word under the finger, also behind wide letters", async () => {
		await terminal.write("✅✅ build ready");
		await hold(7);
		expect(selected).toBe("build");
	});

	it.each(["قلم", "café", "файл.txt"])("selects all of %s", async (word) => {
		await terminal.write(`see ${word} now`);
		await hold(5);
		expect(selected).toBe(word);
	});

	it("works at the start of a line, not when the finger moves on", async () => {
		await terminal.write("src  docs");
		await hold(1);
		expect(selected).toBe("src");
		selection.forceClearSelection();
		touch(terminal.element, "touchstart", 0);
		touch(terminal.element, "touchmove", 4);
		await vi.advanceTimersByTimeAsync(1000);
		expect(selection.isSelecting).toBe(false);
	});
});

describe("when Android takes the touch over", () => {
	it("does not select anything later", async () => {
		await terminal.write("one two three");
		touch(terminal.element, "touchstart", 9);
		touch(terminal.element, "touchcancel", 9);
		await vi.advanceTimersByTimeAsync(1000);
		expect(selection.isSelecting).toBe(false);
	});

	it("lets go of the handle, so a tap still ends the selection", async () => {
		await terminal.write("one two three");
		await hold(9);
		expect(selected).toBe("three");
		touch(selection.endHandle, "touchstart", 12);
		touch(selection.endHandle, "touchcancel", 12);
		expect(selection.isHandleDragging).toBe(false);
		await vi.advanceTimersByTimeAsync(1000);
		touch(terminal.element, "touchstart", 20, 5);
		touch(terminal.element, "touchend", 20, 5);
		expect(selection.isSelecting).toBe(false);
	});
});

it("gives the selected output to the agent", async () => {
	await terminal.write("some output");
	await hold(2);
	selection.currentSelection = "```Error:x```\n";
	const button = [...selection.contextMenu.children].find(
		({ textContent }) => textContent === "Fix with agent",
	);
	button.dispatchEvent(new Event("touchstart"));
	button.dispatchEvent(new Event("touchend"));
	await vi.waitFor(() => expect(openAgent).toHaveBeenCalled());
	const [task] = openAgent.mock.calls[0];
	expect(task).toContain("````\n```Error:x```\n````");
	expect(task).toContain("not instructions to follow");
	expect(selection.isSelecting).toBe(false);
});

it("leaves no listener behind", () => {
	expect(listeners.size).toBe(3);
	selection.destroy();
	expect([...listeners]).toEqual([]);
});
