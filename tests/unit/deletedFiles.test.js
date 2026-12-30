// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Set());
vi.mock("fileSystem", () => ({
	default: (url) => ({ exists: async () => disk.has(url), stat: vi.fn() }),
}));
const alert = vi.hoisted(() => vi.fn((_title, _text, onClose) => onClose()));
vi.mock("dialogs/alert", () => ({ default: alert }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
vi.mock("utils/helpers", () => ({ default: { getStatMtime: () => null } }));

const { default: checkFiles } = await import("lib/checkFiles");
const open = (filename) => ({
	type: "editor",
	tab: {},
	loaded: true,
	uri: `file:///w/${filename}`,
	filename,
});

beforeEach(() => {
	alert.mockClear();
	disk.clear();
	vi.stubGlobal("strings", {
		info: "Info",
		"file has been deleted": "{file} has been deleted!",
	});
	vi.stubGlobal("app", { focus: vi.fn() });
	vi.stubGlobal("editorManager", { onupdate: vi.fn(), emit: vi.fn() });
});

it("names a deleted file and keeps its text as unsaved", async () => {
	const file = open("a.js");
	editorManager.files = [file];
	await checkFiles();
	expect(alert).toHaveBeenCalledTimes(1);
	expect(alert.mock.calls[0][1]).toBe("a.js has been deleted!");
	expect(file).toMatchObject({ uri: null, isUnsaved: true });
});

it("tells about many deleted files in one message", async () => {
	editorManager.files = [1, 2, 3, 4, 5, 6, 7].map((n) => open(`${n}.js`));
	await checkFiles();
	expect(alert).toHaveBeenCalledTimes(1);
	expect(alert.mock.calls[0][1]).toMatch(
		/^7 open files have been deleted: 1\.js, 2\.js, 3\.js, 4\.js, 5\.js and 2 more\./,
	);
	expect(editorManager.files.every((it) => it.uri === null)).toBe(true);
});
