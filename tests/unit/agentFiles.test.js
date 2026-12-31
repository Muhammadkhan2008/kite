import { EditorState } from "@codemirror/state";
import { beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";

const disk = vi.hoisted(() => new Map());
vi.mock("fileSystem", () => ({
	default: (url) => ({
		readFile: async (charset) =>
			charset ? disk.get(url) : new TextEncoder().encode(disk.get(url)),
		writeFile: async (content) => disk.set(url, content),
		exists: async () => disk.has(url) || url === "file:///w",
		createFile: async (name, content) => disk.set(`${url}/${name}`, content),
		delete: async () => disk.delete(url),
		stat: async () => ({ isDirectory: false }),
		lsDir: async () => [],
	}),
}));
vi.mock("lib/checkFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/settings", () => ({
	default: { value: { defaultFileEncoding: "UTF-8" } },
}));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
const checkFiles = vi.hoisted(() => ({ quietly: vi.fn(async () => {}) }));
vi.mock("lib/checkFiles", () => ({ default: checkFiles }));

await phoneEncodings();
const { getTool } = await import("agent/tools");
const { undoIo } = await import("agent/fileText");
const { default: ChangeSet } = await import("agent/changes");
const { projectSnapshot } = await import("agent/context");

const URL = "file:///w/a.js";
const workspace = { url: "file:///w", name: "w", terminalPath: "/w" };
const run = (name, args, more) =>
	getTool(name).run(args, { workspace, ...more });

/** An open tab; `text` is what the editor shows. */
function openTab(text, more = {}) {
	const tab = {
		type: "editor",
		uri: URL,
		filename: "a.js",
		isUnsaved: false,
		session: { doc: text },
		makeActive() {},
		save: vi.fn(async () => {
			disk.set(tab.uri, tab.session.doc);
			return true;
		}),
		...more,
	};
	editorManager.getFile = (url) => (url === tab.uri ? tab : null);
	editorManager.activeFile = tab;
	editorManager.editor = {
		get state() {
			const doc = String(tab.session.doc);
			const anchor = Math.min(4, doc.length);
			return EditorState.create({ doc, selection: { anchor, head: 0 } });
		},
		dispatch(edit) {
			tab.session.doc = this.state.update(edit).state.doc.toString();
		},
	};
	return tab;
}

beforeEach(() => {
	disk.clear();
	checkFiles.quietly.mockReset();
	globalThis.editorManager = { getFile: () => null, activeFile: null };
});

describe("several files in one call", () => {
	const both = { path: "a.js", more_paths: ["b.js", "a.js"] };

	it("answers with all of them, and says which one it could not read", async () => {
		disk.set(URL, "one\ntwo\nthree");
		disk.set("file:///w/b.js", "other");
		expect(await run("read_file", { ...both, start_line: 3 })).toBe(
			"a.js (3 lines)\n3\tthree\n\nb.js (1 lines)\n1\tother",
		);
		disk.set("file:///w/.env", "KEY=1");
		const some = { path: "a.js", more_paths: [".env"] };
		const answer = await run("read_file", some, { privateFiles: true });
		expect(answer).toContain("1\tone");
		expect(answer).toMatch(/\n\.env: /);
		expect(answer).not.toContain("KEY=1");
	});

	it("fails when none can be read", async () => {
		const env = { path: ".env", more_paths: ["x/.env"] };
		disk.set("file:///w/.env", "KEY=1");
		disk.set("file:///w/x/.env", "KEY=1");
		await expect(run("read_file", env, { privateFiles: true })).rejects.toThrow(
			/\.env/,
		);
	});
});

it("does not name a file of the phone while the agent works on a VM", async () => {
	openTab("text");
	const vm = { url: "sftp://vm1/home/me/app", name: "app", vm: { id: "vm1" } };
	const state = (place) =>
		getTool("get_editor_state").run({}, { workspace: place });
	expect(await state(vm)).toMatch(/^No file of this workspace/);
	expect(await state(workspace)).toContain("file: a.js");
});

describe("files with Windows line breaks", () => {
	it("can be edited over several lines and keep their line breaks", async () => {
		disk.set(URL, "one\r\ntwo\r\nthree\r\n");
		expect(await run("read_file", { path: "a.js" })).not.toContain("\r");
		await run("edit_file", {
			path: "a.js",
			old_text: "one\ntwo",
			new_text: "1\n2",
		});
		expect(disk.get(URL)).toBe("1\r\n2\r\nthree\r\n");
		await run("write_file", { path: "a.js", content: "x\ny\n" });
		expect(disk.get(URL)).toBe("x\r\ny\r\n");
	});

	it("are undone without a false warning, also after a delete", async () => {
		const before = "one\r\ntwo\r\n";
		disk.set(URL, before);
		const edit = new ChangeSet();
		await run(
			"edit_file",
			{ path: "a.js", old_text: "two", new_text: "2" },
			{ changes: edit },
		);
		// The agent's file is open now, and the editor holds plain line breaks.
		const tab = openTab("one\n2\n", {
			save: async () => {
				disk.set(URL, tab.session.doc.replace(/\n/g, "\r\n"));
				return true;
			},
		});
		expect(await edit.undo(URL, undoIo(workspace))).toEqual({ ok: true });
		expect(disk.get(URL)).toBe(before);

		editorManager.getFile = () => null;
		const removed = new ChangeSet();
		await run("delete_path", { path: "a.js" }, { changes: removed });
		expect(disk.has(URL)).toBe(false);
		await removed.undo(URL, undoIo(workspace));
		expect(disk.get(URL)).toBe(before);
	});
});

describe("files that are open in the editor", () => {
	it("are read again when a command changed them on disk", async () => {
		disk.set(URL, "new from the command");
		const tab = openTab("old");
		checkFiles.quietly.mockImplementation(async ([file]) => {
			file.session.doc = "new from the command";
		});
		expect(await run("read_file", { path: "a.js" })).toContain(
			"new from the command",
		);
		tab.isUnsaved = true;
		tab.session.doc = "typed by the user";
		expect(await run("read_file", { path: "a.js" })).toContain(
			"typed by the user",
		);
	});

	it("are waited for while their text still loads", async () => {
		disk.set(URL, "the text");
		const tab = openTab("", {
			load: async () => {
				tab.session.doc = "the text";
			},
		});
		expect(await run("read_file", { path: "a.js" })).toContain("the text");
	});

	it("are written again after a command deleted them", async () => {
		const tab = openTab("old\n", { eol: "unix" });
		tab.save = vi.fn(async () => {
			// As lib/saveFile, which reads the file first.
			if (!disk.has(URL)) return false;
			disk.set(URL, tab.session.doc);
			return true;
		});
		expect(await run("write_file", { path: "a.js", content: "new\n" })).toMatch(
			/a\.js/,
		);
		expect(disk.get(URL)).toBe("new\n");
	});

	it("are not shown to the model once they are gone", async () => {
		openTab("old\n");
		await expect(run("read_file", { path: "a.js" })).rejects.toThrow(
			/not exist/,
		);
	});

	it("are not reported as written when saving failed", async () => {
		openTab("old", { save: async () => false });
		const changes = new ChangeSet();
		await expect(
			run("write_file", { path: "a.js", content: "new" }, { changes }),
		).rejects.toThrow(/could not be saved/);
	});
});

describe("what the model is told about the editor", () => {
	it("leaves the text of a secret file out with Kite Cloud", async () => {
		const tab = openTab("KEY=1234", {
			uri: "file:///w/.env",
			filename: ".env",
		});
		const seen = () =>
			projectSnapshot(workspace, getTool, { privateFiles: true });
		expect(await seen()).toContain("file: .env");
		expect(await seen()).not.toContain("KEY");
		expect(await projectSnapshot(workspace, getTool)).toContain("KEY");
		tab.uri = "file:///w/a.js";
		expect(await seen()).toContain("KEY");
	});

	it("names a file of a folder with a similar name in full", async () => {
		openTab("text", { uri: "file:///w2/a.js" });
		expect(await run("get_editor_state", {})).toContain(
			"file: file:///w2/a.js",
		);
	});

	it("never tells the password of a server", async () => {
		openTab("text", { uri: "ftp://sam:secret@nas:21/www/a.js?mode=active" });
		const told = await projectSnapshot(workspace, getTool);
		expect(told).toContain("file: ftp://sam@nas/www/a.js");
		expect(told).not.toContain("secret");
	});
});
