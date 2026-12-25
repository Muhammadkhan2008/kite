import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";
import { emitLines } from "../phoneProcess";

const disk = vi.hoisted(() => new Map());
const listing = vi.hoisted(() => new Map());

vi.mock("fileSystem", () => ({
	default: (url) => ({
		readFile: async (charset) => {
			if (!disk.has(url)) throw new Error("not found");
			return charset ? disk.get(url) : new TextEncoder().encode(disk.get(url));
		},
		writeFile: async (content) => disk.set(url, content),
		exists: async () => disk.has(url) || url === "file:///w",
		createFile: async (name, content) => disk.set(`${url}/${name}`, content),
		createDirectory: async (name) => disk.set(`${url}/${name}`, null),
		lsDir: async () => {
			if (url.endsWith("/locked")) throw new Error("Permission denied");
			return listing.get(url) || [];
		},
	}),
}));
vi.mock("lib/checkFiles", () => ({ default: { quietly: async () => {} } }));
vi.mock("lib/checkFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/settings", () => ({
	default: { value: { defaultFileEncoding: "UTF-8" } },
}));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));

await phoneEncodings();
const { getTool } = await import("agent/tools");
const ctx = { workspace: { url: "file:///w", name: "w", terminalPath: "/w" } };

describe("agent tools", () => {
	beforeEach(() => {
		disk.clear();
		globalThis.editorManager = { getFile: () => null };
	});

	it("writes new files and creates missing folders", async () => {
		const result = await getTool("write_file").run(
			{ path: "src/app.js", content: "a\nb" },
			ctx,
		);
		expect(result).toBe("Wrote src/app.js (2 lines)");
		expect(disk.get("file:///w/src/app.js")).toBe("a\nb");
		expect(disk.has("file:///w/src")).toBe(true);
	});

	it("edits a unique snippet and refuses ambiguous or missing ones", async () => {
		disk.set("file:///w/a.txt", "one\ntwo\ntwo\nthree");
		const edit = getTool("edit_file");
		await expect(
			edit.run({ path: "a.txt", old_text: "two", new_text: "2" }, ctx),
		).rejects.toThrow(/matches 2 places/);
		await expect(
			edit.run({ path: "a.txt", old_text: "four", new_text: "4" }, ctx),
		).rejects.toThrow(/not found/);
		const result = await edit.run(
			{ path: "a.txt", old_text: "three", new_text: "3 $& $1" },
			ctx,
		);
		expect(result).toBe("Edited a.txt at line 4");
		expect(disk.get("file:///w/a.txt")).toBe("one\ntwo\ntwo\n3 $& $1");
	});

	it("edits every place when asked, and says where the others are", async () => {
		disk.set("file:///w/a.txt", "one\ntwo\ntwo\n");
		const edit = getTool("edit_file");
		const args = { path: "a.txt", old_text: "two", new_text: "2" };
		await expect(edit.run(args, ctx)).rejects.toThrow("(lines 2, 3)");
		expect(await edit.run({ ...args, replace_all: true }, ctx)).toBe(
			"Edited a.txt in 2 places",
		);
		expect(disk.get("file:///w/a.txt")).toBe("one\n2\n2\n");
	});

	it("tells the model what stands there, but not for a secret file", async () => {
		disk.set("file:///w/.env", "TOKEN=abcd\nHOST=local\n");
		const edit = getTool("edit_file");
		const args = { path: ".env", old_text: "HOST=local\nX=1", new_text: "" };
		await expect(edit.run(args, ctx)).rejects.toThrow("1\tTOKEN=abcd");
		const cloud = { ...ctx, privateFiles: true };
		const refusal = await edit.run(args, cloud).catch((error) => error.message);
		expect(refusal).toContain("not found in .env");
		expect(refusal).not.toContain("abcd");
	});

	it("does not send a picture as text", async () => {
		disk.set("file:///w/logo.png", "\x89PNG\0\0\0data");
		await expect(
			getTool("read_file").run({ path: "logo.png" }, ctx),
		).rejects.toThrow("logo.png is not a text file");
	});

	it("lists and searches around a locked folder", async () => {
		const entry = (name, isDirectory) => ({
			name,
			isDirectory,
			url: `file:///w/${name}`,
		});
		listing.set("file:///w", [entry("locked", true), entry("a.txt", false)]);
		disk.set("file:///w/a.txt", "find me");
		expect(await getTool("list_files").run({}, ctx)).toBe(
			"locked/\nlocked/ (cannot be read)\na.txt",
		);
		const found = await getTool("search_text").run({ query: "find" }, ctx);
		expect(found).toContain("a.txt:1: find me");
		expect(found).toContain("Folders that could not be read: locked.");
		const missing = await getTool("search_text").run({ query: "zzz" }, ctx);
		expect(missing).toContain("No matches in the files searched");
	});

	it("names the open file the way the other tools take it", async () => {
		const doc = { lineAt: () => ({ number: 3 }) };
		const main = { from: 0, to: 0, head: 0 };
		globalThis.editorManager = {
			activeFile: { type: "editor", uri: "file:///w/my%20page.html" },
			editor: { state: { doc, selection: { main } } },
		};
		expect(await getTool("get_editor_state").run({}, ctx)).toContain(
			"file: my page.html\n",
		);
	});

	it("does not say it opened a file that is not there", async () => {
		const dispatch = vi.fn();
		const doc = { lines: 9, line: () => ({ from: 5 }) };
		// What the user looks at, and what openFile leaves on screen when it fails.
		editorManager.activeFile = { type: "editor", uri: "file:///w/other.js" };
		editorManager.editor = { state: { doc }, dispatch };
		const open = getTool("open_file");
		await expect(open.run({ path: "no.js" }, ctx)).rejects.toThrow(
			"no.js does not exist",
		);
		disk.set("file:///w/locked.js", "x");
		await open.run({ path: "locked.js", line: 2 }, ctx);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("reads files with line numbers and ranges", async () => {
		disk.set("file:///w/b.txt", "x\ny\nz");
		const text = await getTool("read_file").run(
			{ path: "b.txt", start_line: 2, end_line: 3 },
			ctx,
		);
		expect(text).toBe("b.txt (3 lines)\n2\ty\n3\tz");
	});

	it("says how much of a long output is missing", async () => {
		const line = "x".repeat(99);
		globalThis.Executor = {
			BackgroundExecutor: {
				start: async (script, onEvent) => {
					setTimeout(() => {
						for (let i = 0; i < 1000; i++) onEvent("stdout", line);
						onEvent("exit", "0");
					});
					return "p1";
				},
			},
		};
		const output = await getTool("run_command").run({ command: "yes" }, ctx);
		// 1000 lines of 100 characters, without the last line break.
		expect(output).toContain(`… (${99_999 - 12_000} chars cut)`);
	});

	it("runs commands in the project folder and reports the exit code", async () => {
		const scripts = [];
		globalThis.Executor = {
			BackgroundExecutor: {
				start: vi.fn(async (script, onEvent, alpine) => {
					expect(alpine).toBe(true);
					scripts.push(script);
					setTimeout(() => {
						emitLines(onEvent, "stdout", "a.txt\n\n  b.txt\n");
						onEvent("exit", "3");
					});
					return "p1";
				}),
			},
		};
		const output = await getTool("run_command").run(
			{ command: "echo hello" },
			ctx,
		);
		expect(output).toBe("exit code: 3 (in /w)\na.txt\n\n  b.txt");
		// The sandbox execs its arguments, so the script must be one sh -c word.
		expect(scripts[0].startsWith("sh -c '")).toBe(true);
		const inner = execFileSync(
			"sh",
			["-c", `printf %s ${scripts[0].slice(6)}`],
			{ encoding: "utf8" },
		);
		expect(inner).toContain("cd '/w' || {");
		expect(inner).toContain("timeout 120 sh -c 'echo hello'");
	});

	it("refuses to run when the project folder cannot be entered", async () => {
		globalThis.Executor = {
			BackgroundExecutor: {
				start: vi.fn(async (script, onEvent) => {
					setTimeout(() => {
						emitLines(onEvent, "stdout", "__KITE_CWD_FAILED\n");
						onEvent("exit", "97");
					});
					return "p2";
				}),
			},
		};
		await expect(
			getTool("run_command").run({ command: "pwd" }, ctx),
		).rejects.toThrow(/Nothing was run/);
		await expect(
			getTool("run_command").run(
				{ command: "pwd" },
				{ workspace: { url: "content://x", name: "x", terminalPath: null } },
			),
		).rejects.toThrow(/not reachable/);
	});

	it("stops the running process when the task is stopped", async () => {
		let exit;
		const stop = vi.fn(async () => exit("143"));
		globalThis.Executor = {
			BackgroundExecutor: {
				start: vi.fn(async (script, onEvent) => {
					exit = (code) => onEvent("exit", code);
					return "p3";
				}),
				stop,
			},
		};
		const controller = new AbortController();
		const run = getTool("run_command").run(
			{ command: "sleep 100" },
			{ ...ctx, signal: controller.signal },
		);
		await new Promise((resolve) => setTimeout(resolve, 5));
		controller.abort();
		await expect(run).rejects.toMatchObject({ name: "AbortError" });
		expect(stop).toHaveBeenCalledWith("p3");
	});

	it("says so when it cannot confirm a stopped process ended", async () => {
		globalThis.Executor = {
			BackgroundExecutor: {
				start: vi.fn(async () => "p4"),
				stop: vi.fn(async () => {
					throw new Error("no such process");
				}),
			},
		};
		const controller = new AbortController();
		const run = getTool("run_command").run(
			{ command: "sleep 100" },
			{ ...ctx, signal: controller.signal },
		);
		await new Promise((resolve) => setTimeout(resolve, 5));
		controller.abort();
		await expect(run).rejects.toMatchObject({
			name: "AbortError",
			unconfirmed: true,
		});
	}, 8000);

	it("says when a search did not cover every file", async () => {
		const files = Array.from({ length: 2005 }, (_, i) => ({
			name: `f${i + 1}.js`,
			url: `file:///w/f${i + 1}.js`,
			isDirectory: false,
		}));
		for (const file of files) disk.set(file.url, "nothing");
		disk.set("file:///w/f2005.js", "needle");
		listing.set("file:///w", files);
		const result = await getTool("search_text").run({ query: "needle" }, ctx);
		expect(result).toMatch(/No matches in the files searched/);
		expect(result).toMatch(/INCOMPLETE/);
		listing.set("file:///w", files.slice(0, 450));
		disk.set("file:///w/f401.js", "needle");
		const small = await getTool("search_text").run({ query: "needle" }, ctx);
		expect(small).toMatch(/^f401\.js:1: needle/);
		expect(small).toMatch(/Searched 450 of 450 files/);
	});

	it("says when one file has more matches than are shown", async () => {
		listing.set("file:///w", [
			{ name: "big.txt", url: "file:///w/big.txt", isDirectory: false },
		]);
		disk.set("file:///w/big.txt", Array(150).fill("needle").join("\n"));
		const result = await getTool("search_text").run({ query: "needle" }, ctx);
		expect(
			result.split("\n").filter((line) => line.startsWith("big")),
		).toHaveLength(100);
		expect(result).toMatch(/TRUNCATED: showing the first 100 matches/);
	});

	it.each([
		[99, false],
		[100, false],
		[101, true],
	])("with %i matches, says the list is cut off: %s", async (count, cut) => {
		listing.set("file:///w", [
			{ name: "a.txt", url: "file:///w/a.txt", isDirectory: false },
			{ name: "z.txt", url: "file:///w/z.txt", isDirectory: false },
		]);
		disk.set(
			"file:///w/a.txt",
			Array(count - 1)
				.fill("needle")
				.join("\n"),
		);
		disk.set("file:///w/z.txt", "needle");
		const result = await getTool("search_text").run({ query: "needle" }, ctx);
		const lines = result.split("\n").filter((line) => /^[az]\.txt:/.test(line));
		expect(lines).toHaveLength(Math.min(count, 100));
		expect(/TRUNCATED/.test(result)).toBe(cut);
		// The file that was not opened is named, never counted as searched.
		expect(result).toContain(`Searched ${cut ? 1 : 2} of 2 files`);
		expect(result.includes("before z.txt")).toBe(cut);
	});

	it("does not answer 'No matches' when no file could be read", async () => {
		listing.set("file:///w", [
			{ name: "gone.js", url: "file:///w/gone.js", isDirectory: false },
		]);
		const result = await getTool("search_text").run({ query: "x" }, ctx);
		expect(result).toMatch(/^No files could be searched/);
		expect(result).not.toMatch(/^No matches/);
	});

	it("refuses to delete the workspace root", async () => {
		await expect(
			getTool("delete_path").run({ path: "." }, ctx),
		).rejects.toThrow(/root/);
	});
});
