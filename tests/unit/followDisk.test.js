// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map());
vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => disk.has(url),
		stat: async () => ({ modifiedDate: disk.get(url)?.time }),
		readFile: async () => disk.get(url).text,
	}),
}));
vi.mock("dialogs/alert", () => ({ default: vi.fn((a, b, done) => done()) }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn(async () => false) }));
vi.mock("lib/settings", () => ({ default: { value: { checkFiles: true } } }));
vi.mock("utils/helpers", () => ({
	default: {
		getStatMtime: (stat) => stat?.modifiedDate ?? null,
		sortDir: (list) =>
			[...list].sort(
				(a, b) => b.isDirectory - a.isDirectory || a.name.localeCompare(b.name),
			),
		getIconForFile: () => "icon",
		getIconForFolder: () => "icon",
	},
}));

vi.stubGlobal("tag", (await import("html-tag-js")).default);

const { default: FileTree } = await import("components/fileTree");
const { default: alert } = await import("dialogs/alert");
const { default: confirm } = await import("dialogs/confirm");
const { default: followDisk } = await import("lib/followDisk");
const { default: watchFolder } = await import("lib/watchFolder");
const { Text } = await import("@codemirror/state");

const watchers = new Map();
/** What Android reports when a program changes something in a folder. */
const changed = (folder, names) =>
	watchers.get(folder)?.forEach((call) => call(names));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
	disk.clear();
	watchers.clear();
	vi.clearAllMocks();
	vi.stubGlobal("strings", { warning: "", info: "", "file changed": "" });
	vi.stubGlobal("app", { focus: vi.fn() });
	vi.stubGlobal("sdcard", {
		watchFolder(address, call) {
			const folder = address.replace(/\/$/, "");
			if (!watchers.has(folder)) watchers.set(folder, new Set());
			watchers.get(folder).add(call);
			return { unwatch: () => watchers.get(folder).delete(call) };
		},
	});
});

describe("the explorer follows the disk", () => {
	const folder = (name) => ({
		name,
		url: `file:///p/${name}`,
		isDirectory: true,
	});
	const file = (name) => ({
		name,
		url: `file:///p/${name}`,
		isDirectory: false,
	});
	const names = (tree) =>
		[...tree.container.querySelectorAll("[data-url]")].map(
			(el) => el.dataset.name,
		);

	it("shows what an agent adds and removes, and keeps open folders open", async () => {
		const lists = {
			"file:///p": [folder("src"), file("a.js"), file("old.js")],
			"file:///p/src": [{ ...file("x.js"), url: "file:///p/src/x.js" }],
		};
		const onSync = vi.fn();
		const tree = new FileTree(document.createElement("ul"), {
			getEntries: async (url) => lists[url],
			watch: (url, call) => sdcard.watchFolder(url, call).unwatch,
			expandedState: { "file:///p/src": true },
			onSync,
		});
		await tree.load("file:///p");
		await settle();
		expect(names(tree)).toEqual(["src", "x.js", "a.js", "old.js"]);
		const $open = tree.findElement("file:///p/src/x.js");

		lists["file:///p"] = [
			folder("new"),
			folder("src"),
			file("a.js"),
			file("b.js"),
		];
		changed("file:///p", ["new", "b.js", "old.js"]);
		await settle();
		expect(names(tree)).toEqual(["new", "src", "x.js", "a.js", "b.js"]);
		expect(tree.findElement("file:///p/src/x.js")).toBe($open);
		expect(onSync.mock.calls[0][1].map((entry) => entry.name)).toEqual([
			"new",
			"b.js",
		]);
		expect(onSync.mock.calls[0][2].map((entry) => entry.name)).toEqual([
			"old.js",
		]);

		tree.destroy();
		expect([...watchers.values()].every((calls) => !calls.size)).toBe(true);
	});

	it("also finds a new file that Android did not report", async () => {
		vi.useFakeTimers();
		try {
			disk.set("file:///p", { time: 1 });
			const onChange = vi.fn();
			const stop = watchFolder("file:///p", onChange);
			await vi.advanceTimersByTimeAsync(11000);
			expect(onChange).not.toHaveBeenCalled();
			disk.set("file:///p", { time: 2 });
			await vi.advanceTimersByTimeAsync(5000);
			expect(onChange).toHaveBeenCalledExactlyOnceWith([]);
			stop();
			disk.set("file:///p", { time: 3 });
			await vi.advanceTimersByTimeAsync(11000);
			expect(onChange).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it("finds one that came right after the folder was opened", async () => {
		vi.useFakeTimers();
		try {
			disk.set("file:///p", { time: 1 });
			const onChange = vi.fn();
			const stop = watchFolder("file:///p", onChange);
			await vi.advanceTimersByTimeAsync(1000);
			disk.set("file:///p", { time: 2 });
			await vi.advanceTimersByTimeAsync(11000);
			expect(onChange).toHaveBeenCalledExactlyOnceWith([]);
			stop();
		} finally {
			vi.useRealTimers();
		}
	});

	it("does not lose a file when an older reading of the folder ends later", async () => {
		const answers = [];
		const tree = new FileTree(document.createElement("ul"), {
			getEntries: () => new Promise((resolve) => answers.push(resolve)),
			watch: (url, call) => sdcard.watchFolder(url, call).unwatch,
		});
		const loaded = tree.load("file:///p");
		answers[0]([file("a.js")]);
		await loaded;
		changed("file:///p", ["a.js"]);
		changed("file:///p", ["b.js"]);
		await settle();
		answers[2]?.([file("a.js"), file("b.js")]);
		await settle();
		answers[1]([file("a.js")]);
		await settle();
		answers[2]([file("a.js"), file("b.js")]);
		await settle();
		expect(names(tree)).toEqual(["a.js", "b.js"]);
	});

	it("shows a file that was made while the folder was being read", async () => {
		const answers = [];
		const tree = new FileTree(document.createElement("ul"), {
			getEntries: () => new Promise((resolve) => answers.push(resolve)),
			watch: (url, call) => sdcard.watchFolder(url, call).unwatch,
		});
		const loaded = tree.load("file:///p");
		changed("file:///p", ["b.js"]);
		answers[0]([file("a.js")]);
		await loaded;
		await settle();
		answers[1]?.([file("a.js"), file("b.js")]);
		await settle();
		expect(names(tree)).toEqual(["a.js", "b.js"]);
	});

	it("stays as it is while a folder cannot be read", async () => {
		let entries = [file("a.js")];
		const tree = new FileTree(document.createElement("ul"), {
			getEntries: async () => entries || Promise.reject(new Error("gone")),
			watch: (url, call) => sdcard.watchFolder(url, call).unwatch,
		});
		await tree.load("file:///p");
		entries = null;
		changed("file:///p", []);
		await settle();
		expect(names(tree)).toEqual(["a.js"]);
	});
});

describe("open files follow the disk", () => {
	function openEditorFile(name, text) {
		const uri = `file:///p/${name}`;
		disk.set(uri, { text, time: 1 });
		const file = {
			id: name,
			type: "editor",
			tab: {},
			loaded: true,
			uri,
			filename: name,
			encoding: "utf-8",
			isUnsaved: false,
			hasVersionMetadata: true,
			savedMtime: 1,
			docVersion: 1,
			session: {
				doc: Text.of(text.split("\n")),
				setValue: vi.fn((value) => {
					file.session.doc = Text.of(value.split("\n"));
				}),
			},
			markDiskChanged({ mtime }) {
				file.diskMtime = mtime;
				file.hasDiskConflict = file.isUnsaved;
			},
			markLoaded: vi.fn(({ mtime }) => {
				file.savedMtime = mtime;
			}),
			flushCacheWrite: async () => {},
			makeActive: vi.fn(),
		};
		return file;
	}

	function start(files) {
		vi.stubGlobal("editorManager", {
			files,
			activeFile: files[0],
			editor: {
				getCursorPosition: () => ({ row: 5, column: 2 }),
				gotoLine: vi.fn(),
			},
			getFile: (id) => files.find((file) => file.id === id),
			on: vi.fn(),
			emit: vi.fn(),
			onupdate: vi.fn(),
		});
		followDisk();
	}

	it("shows what an agent wrote without asking or switching tabs", async () => {
		const [a, b] = [
			openEditorFile("a.js", "one"),
			openEditorFile("b.js", "two"),
		];
		start([a, b]);
		disk.set(a.uri, { text: "one new", time: 2 });
		disk.set(b.uri, { text: "two new", time: 2 });
		changed("file:///p", ["a.js", "b.js"]);
		await settle();
		expect(a.session.doc.toString()).toBe("one new");
		expect(b.session.doc.toString()).toBe("two new");
		expect(confirm).not.toHaveBeenCalled();
		expect(b.makeActive).not.toHaveBeenCalled();
		// Going to a line would take the keyboard from the terminal or the chat.
		expect(editorManager.editor.gotoLine).not.toHaveBeenCalled();
	});

	it("also finds a write that Android did not report", async () => {
		vi.useFakeTimers();
		try {
			const file = openEditorFile("a.js", "one");
			start([file]);
			await vi.advanceTimersByTimeAsync(5000);
			expect(file.session.setValue).not.toHaveBeenCalled();
			disk.set(file.uri, { text: "one new", time: 2 });
			await vi.advanceTimersByTimeAsync(5000);
			expect(file.session.doc.toString()).toBe("one new");
		} finally {
			vi.useRealTimers();
		}
	});

	it("looks again at a file it read while it was being written", async () => {
		vi.useFakeTimers({ now: 1_700_000_000_400 });
		try {
			const file = openEditorFile("a.js", "one");
			start([file]);
			// Older phones and memory cards tell the time in whole seconds.
			const time = 1_700_000_000_000;
			disk.set(file.uri, { text: "", time });
			changed("file:///p", ["a.js"]);
			await vi.advanceTimersByTimeAsync(500);
			expect(file.session.doc.toString()).toBe("");
			disk.set(file.uri, { text: "all of it", time });
			await vi.advanceTimersByTimeAsync(5000);
			expect(file.session.doc.toString()).toBe("all of it");
			// Once the time is old enough, it is only the time that is read.
			await vi.advanceTimersByTimeAsync(4000);
			disk.get(file.uri).text = "not read";
			await vi.advanceTimersByTimeAsync(9000);
			expect(file.session.doc.toString()).toBe("all of it");
		} finally {
			vi.useRealTimers();
		}
	});

	it("never replaces unsaved work", async () => {
		const file = openEditorFile("a.js", "mine");
		file.isUnsaved = true;
		start([file]);
		disk.set(file.uri, { text: "theirs", time: 2 });
		changed("file:///p", ["a.js"]);
		await settle();
		expect(file.session.setValue).not.toHaveBeenCalled();
		expect(file.hasDiskConflict).toBe(true);
	});

	it("does not take its own save for a change by somebody else", async () => {
		const file = openEditorFile("a.js", "mine");
		file.isUnsaved = true;
		start([file]);
		// Android reports the write while the save still goes on.
		file.isSaving = true;
		disk.set(file.uri, { text: "mine", time: 2 });
		changed("file:///p", ["a.js"]);
		await settle();
		expect(alert).not.toHaveBeenCalled();
		expect(file.hasDiskConflict).toBeFalsy();

		file.isUnsaved = false;
		file.savedMtime = 2;
		disk.set(file.uri, { text: "theirs", time: 3 });
		changed("file:///p", ["a.js"]);
		await settle();
		expect(file.session.doc.toString()).toBe("theirs");
	});

	it("waits when a program replaces the file by removing it first", async () => {
		const file = openEditorFile("a.js", "one");
		start([file]);
		disk.delete(file.uri);
		changed("file:///p", ["a.js"]);
		await settle();
		expect(file.uri).toBe("file:///p/a.js");
	});
});
