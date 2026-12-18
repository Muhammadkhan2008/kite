import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map());

vi.mock("fileSystem", () => ({
	default: (url) => ({
		readFile: async () => {
			if (!disk.has(url)) throw new Error("not found");
			return disk.get(url);
		},
		writeFile: async (content) => disk.set(url, content),
		exists: async () => disk.has(url) || url === "file:///w",
		createFile: async (name, content) => disk.set(`${url}/${name}`, content),
		createDirectory: async (name) => disk.set(`${url}/${name}`, null),
	}),
}));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({ default: vi.fn() }));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));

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

	it("reads files with line numbers and ranges", async () => {
		disk.set("file:///w/b.txt", "x\ny\nz");
		const text = await getTool("read_file").run(
			{ path: "b.txt", start_line: 2, end_line: 3 },
			ctx,
		);
		expect(text).toBe("b.txt (3 lines)\n2\ty\n3\tz");
	});

	it("runs commands in Alpine and reports the exit code", async () => {
		const execute = vi.fn(async () => "hello\n__EXIT_CODE=3\n");
		globalThis.Executor = { BackgroundExecutor: { execute } };
		const output = await getTool("run_command").run(
			{ command: "echo hello" },
			ctx,
		);
		expect(output).toBe("exit code: 3\nhello");
		const [script, alpine] = execute.mock.calls[0];
		expect(alpine).toBe(true);
		// The sandbox execs its arguments, so the script must be one sh -c word.
		expect(script.startsWith("sh -c '")).toBe(true);
		const inner = execFileSync("sh", ["-c", `printf %s ${script.slice(6)}`], {
			encoding: "utf8",
		});
		expect(inner).toContain("cd '/w'");
		expect(inner).toContain("timeout 120 sh -c 'echo hello'");
	});

	it("refuses to delete the workspace root", async () => {
		await expect(
			getTool("delete_path").run({ path: "." }, ctx),
		).rejects.toThrow(/root/);
	});
});
