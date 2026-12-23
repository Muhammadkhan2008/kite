// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const { palette } = vi.hoisted(() => ({ palette: vi.fn() }));
vi.mock("components/palette", () => ({ default: palette }));
vi.mock("cm/modelist", () => ({ getModes: () => [] }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("lib/startAd", () => ({ default: vi.fn() }));
vi.mock("lib/adRewards", () => ({ default: {} }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));

const { default: helpers } = await import("utils/helpers");
const { default: changeMode } = await import("palettes/changeMode");

function choose(filename, mode) {
	const setMode = vi.fn();
	vi.stubGlobal("editorManager", { activeFile: { filename, setMode } });
	changeMode();
	palette.mock.lastCall[1](mode);
	expect(setMode).toHaveBeenCalledExactlyOnceWith(mode);
}

beforeEach(() => {
	localStorage.clear();
	vi.stubGlobal("strings", {});
});

it("a language chosen for a file is for files of the same kind", () => {
	choose("main.inc", "php");
	expect(helpers.getAssociatedMode("other.inc")).toBe("php");
	expect(helpers.getAssociatedMode("other.js")).toBeUndefined();
});

it("a name without an ending stands for itself only", () => {
	choose("deploy", "shell");
	choose(".envrc", "properties");
	expect(helpers.getAssociatedMode("deploy")).toBe("shell");
	expect(helpers.getAssociatedMode(".envrc")).toBe("properties");
	for (const name of ["Makefile", "LICENSE", ".gitignore"])
		expect(helpers.getAssociatedMode(name)).toBeUndefined();
});
