import { beforeEach, expect, it, vi } from "vitest";

const { fs, box } = vi.hoisted(() => ({
	fs: { stat: vi.fn(), readFile: vi.fn() },
	box: vi.fn(() => ({ onclick() {} })),
}));
vi.mock("fileSystem", () => ({ default: () => fs }));
vi.mock("dialogs/dialog", () => ({ default: box }));
vi.mock("dialogs/loader", () => ({
	default: { showTitleLoader() {}, removeTitleLoader() {} },
}));
vi.mock("lib/settings", () => ({
	default: { value: { defaultFileEncoding: "UTF-8" } },
}));
vi.mock("utils/helpers", () => ({
	default: { getVirtualPath: (url) => url, error: vi.fn() },
}));

const { default: showFileInfo } = await import("lib/showFileInfo");

beforeEach(() => {
	vi.stubGlobal("strings", {
		"line count": "Lines",
		"word count": "Words",
	});
	vi.stubGlobal("editorManager", {});
	fs.stat.mockResolvedValue({
		name: "notes.txt",
		lastModified: 0,
		length: 10,
		type: "text/plain",
	});
});

it.each([
	["", 1, 0],
	["one two\n", 2, 2],
	["  one\n\n\ntwo three  ", 4, 3],
	["one\r\ntwo\r\n", 3, 2],
])("counts %j as the editor does", async (text, lines, words) => {
	fs.readFile.mockResolvedValue(text);
	await showFileInfo("file:///notes.txt");
	const html = box.mock.lastCall[1].replace(/<[^>]*>/g, " ");
	expect(html.match(/Lines\D*(\d+)/)?.[1]).toBe(String(lines));
	expect(html.match(/Words\D*(\d+)/)?.[1]).toBe(String(words));
});

it("leaves no copy of a server's file on the phone", async () => {
	fs.readFile.mockResolvedValue("secret");
	fs.createFile = vi.fn();
	fs.exists = vi.fn(async () => false);
	vi.stubGlobal("CACHE_STORAGE", "file:///cache");
	await showFileInfo("sftp://server/notes.txt");
	expect(box.mock.lastCall[1].replaceAll("&#x2F;", "/")).toContain(
		"sftp://server/notes.txt",
	);
	expect(fs.createFile).not.toHaveBeenCalled();
});
