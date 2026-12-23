import { expect, it, vi } from "vitest";

const { palette, openFile } = vi.hoisted(() => ({
	palette: vi.fn(),
	openFile: vi.fn(),
}));
vi.mock("components/palette", () => ({ default: palette }));
vi.mock("lib/openFile", () => ({ default: openFile }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
vi.mock("lib/recents", () => ({ default: { files: ["file:///a.js"] } }));
vi.mock("lib/fileIndex", () => ({
	default: { refreshStale: async () => false },
}));
vi.mock("lib/fileList", () => ({
	default: Object.assign(() => [], { on() {}, off() {} }),
}));
vi.mock("utils/helpers", () => ({
	default: { getVirtualPath: (path) => path },
}));
const { default: findFile } = await import("palettes/findFile");

it("goes to an open file that has no place on the phone yet", async () => {
	const switchFile = vi.fn();
	vi.stubGlobal("document", { querySelector: () => null });
	vi.stubGlobal("strings", {
		"recently used": `Used "just" now`,
		"new file": "New file",
	});
	vi.stubGlobal("editorManager", {
		files: [
			{ id: "tab1", name: "untitled.txt" },
			{ id: "tab2", name: "a.js", uri: "file:///a.js", location: "file:///" },
		],
		switchFile,
	});
	await findFile();
	const [list, select] = palette.mock.lastCall;
	const [unsaved, saved] = await list({}, "");
	expect(saved.text).toContain('data-str="Used &quot;just&quot; now"');

	select(unsaved.value);
	expect(switchFile).toHaveBeenCalledExactlyOnceWith("tab1");
	expect(openFile).not.toHaveBeenCalled();
	select(saved.value);
	expect(openFile).toHaveBeenCalledExactlyOnceWith("file:///a.js");
	select("");
	expect(openFile).toHaveBeenCalledTimes(1);
});
