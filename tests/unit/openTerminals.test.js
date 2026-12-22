// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
tag.get ??= (selector) => document.querySelector(selector);
vi.mock("dialogs/loader", () => ({ default: {} }));
vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("utils/helpers", () => ({ default: {} }));

const { default: openTerminals } = await import(
	"../../src/components/terminal/openTerminals"
);

/** An editor tab or a shell of the panel: both are this component. */
function terminal({ shown = true } = {}) {
	return {
		container: { clientWidth: shown ? 390 : 0 },
		updateOptions: vi.fn(),
		updateScrollbarVisibility: vi.fn(),
		updateImageSupport: vi.fn(),
		fitAndResizeTerminal: vi.fn(),
	};
}

const tab = terminal();
const panelShell = terminal();
const hidden = terminal({ shown: false });

beforeEach(() => {
	vi.clearAllMocks();
	for (const one of [tab, panelShell, hidden]) openTerminals.add(one);
});

it("applies a setting to editor tabs and panel shells", async () => {
	await openTerminals.applySetting("fontSize", 18);
	for (const one of [tab, panelShell, hidden]) {
		expect(one.updateOptions).toHaveBeenCalledWith({ fontSize: 18 });
	}
});

it("fits the rows again when letters change, but not a hidden terminal", async () => {
	await openTerminals.applySetting("fontFamily", "3270 Font");
	expect(tab.updateOptions.mock.calls[0][0].fontFamily).toMatch(
		/^"3270 Font", .*monospace$/,
	);
	expect(tab.fitAndResizeTerminal).toHaveBeenCalledOnce();
	expect(hidden.fitAndResizeTerminal).not.toHaveBeenCalled();
	await openTerminals.applySetting("cursorBlink", false);
	expect(tab.fitAndResizeTerminal).toHaveBeenCalledOnce();
});

it("leaves closed terminals and settings that are no xterm option alone", async () => {
	openTerminals.remove(panelShell);
	await openTerminals.applySetting("confirmTabClose", true);
	expect(tab.updateOptions).not.toHaveBeenCalled();
	await openTerminals.applySetting("imageSupport", true);
	expect(tab.updateImageSupport).toHaveBeenCalledWith(true);
	expect(panelShell.updateImageSupport).not.toHaveBeenCalled();
});
