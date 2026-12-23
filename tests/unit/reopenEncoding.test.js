import { beforeEach, expect, it, vi } from "vitest";

const { fs, confirm, error } = vi.hoisted(() => ({
	fs: { readFile: vi.fn(), stat: vi.fn() },
	confirm: vi.fn(),
	error: vi.fn(),
}));
vi.mock("fileSystem", () => ({ default: (url) => (url ? fs : undefined) }));
vi.mock("components/palette", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: confirm }));
vi.mock("utils/encodings", () => ({ default: {} }));
vi.mock("utils/helpers", () => ({
	default: { error, getStatMtime: (stat) => stat?.modifiedDate ?? null },
}));
const { reopenWithNewEncoding } = await import("palettes/changeEncoding");

let file;
let marked;

beforeEach(() => {
	marked = [];
	file = {
		filename: "a$&b.txt",
		uri: "file:///a.txt",
		encoding: "UTF-8",
		tab: {},
		markChanged: true,
		session: { setValue: () => marked.push(file.markChanged) },
		markLoaded: vi.fn(),
		flushCacheWrite: vi.fn(async () => {}),
	};
	vi.stubGlobal("strings", {
		warning: "Warning",
		"change encoding": "Reopen '{file}' with '{encoding}'?",
	});
	vi.stubGlobal("editorManager", {
		activeFile: file,
		editor: { getCursorPosition: () => ({}), moveCursorToPosition: vi.fn() },
		onupdate: vi.fn(),
		emit: vi.fn(),
	});
	vi.clearAllMocks();
	confirm.mockResolvedValue(true);
	fs.readFile.mockResolvedValue("neu\r\n");
	fs.stat.mockResolvedValue({ modifiedDate: 7 });
});

it("takes the text as the saved one and goes on noticing edits", async () => {
	await reopenWithNewEncoding("windows-1252");
	expect(confirm.mock.lastCall[1]).toBe(
		"Reopen 'a$&b.txt' with 'windows-1252'?",
	);
	expect(marked).toEqual([false]);
	expect(file.markChanged).toBe(true);
	expect(file.markLoaded).toHaveBeenCalledExactlyOnceWith({
		mtime: 7,
		eol: "windows",
	});
	expect(file.encoding).toBe("windows-1252");
});

it("only keeps the encoding of a file that was never saved", async () => {
	file.uri = null;
	await reopenWithNewEncoding("windows-1252");
	expect(confirm).not.toHaveBeenCalled();
	expect(marked).toEqual([]);
	expect(file.encoding).toBe("windows-1252");
	expect(editorManager.emit).toHaveBeenCalledWith("update", "encoding");
});

it("says so when the file cannot be read, and changes nothing", async () => {
	const failure = new Error("gone");
	fs.readFile.mockRejectedValue(failure);
	await reopenWithNewEncoding("windows-1252");
	expect(error).toHaveBeenCalledExactlyOnceWith(failure);
	expect(marked).toEqual([]);
	expect(file.encoding).toBe("UTF-8");
	expect(file.markChanged).toBe(true);
});
