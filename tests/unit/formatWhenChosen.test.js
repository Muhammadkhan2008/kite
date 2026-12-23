import { beforeEach, expect, it, vi } from "vitest";

const { settings, listeners } = vi.hoisted(() => {
	const listeners = [];
	return {
		listeners,
		settings: {
			value: { formatter: {} },
			on: (event, listener) => listeners.push(listener),
			off(event, listener) {
				const index = listeners.indexOf(listener);
				if (index !== -1) listeners.splice(index, 1);
			},
		},
	};
});
vi.mock("lib/settings", () => ({ default: settings }));
const { default: formatWhenChosen } = await import("lib/formatWhenChosen");

const file = { filename: "a.js" };

function choose(mode, id) {
	settings.value.formatter[mode] = id;
	for (const listener of [...listeners]) listener();
}

beforeEach(() => {
	settings.value.formatter = {};
	vi.stubGlobal("acode", { format: vi.fn() });
	vi.stubGlobal("editorManager", { activeFile: file });
});

it("formats once, with what was chosen", () => {
	formatWhenChosen(file, "javascript");
	choose("javascript", "prettier");
	choose("javascript", "lsp");
	expect(acode.format).toHaveBeenCalledExactlyOnceWith(false);
	expect(listeners).toHaveLength(0);
});

it("does so once too when the list was left before", () => {
	formatWhenChosen(file, "javascript");
	formatWhenChosen(file, "javascript");
	expect(listeners).toHaveLength(1);
	choose("javascript", "prettier");
	expect(acode.format).toHaveBeenCalledTimes(1);
});

it("leaves other languages and other files alone", () => {
	formatWhenChosen(file, "javascript");
	choose("css", "prettier");
	formatWhenChosen(file, "javascript");
	editorManager.activeFile = { filename: "b.js" };
	choose("javascript", "prettier");
	expect(acode.format).not.toHaveBeenCalled();
});
