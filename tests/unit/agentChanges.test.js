import { beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";

const disk = vi.hoisted(() => new Map());
const state = vi.hoisted(() => ({ replies: [], sent: [] }));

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
		delete: async () => disk.delete(url),
		stat: async () => ({ isDirectory: disk.get(url) === null }),
		lsDir: async () => [],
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
vi.mock("ai/config", () => ({
	default: {
		value: { permissionMode: "auto", agentInstructions: "" },
		modeChanges: 0,
	},
}));
vi.mock("agent/adapters", () => ({
	default: vi.fn(async ({ messages }) => {
		state.sent.push(messages[messages.length - 1]);
		return state.replies.shift();
	}),
}));
vi.mock("agent/workspace", async (original) => ({
	...(await original()),
	getWorkspace: async () => ({
		url: "file:///w",
		name: "w",
		terminalPath: "/w",
	}),
}));

await phoneEncodings();
const { default: Agent } = await import("agent/agent");
const { undoIo } = await import("agent/fileText");
const { diffLines } = await import("agent/changes");

const workspace = { url: "file:///w", name: "w" };
const call = (id, name, args) => ({ id, name, args });
const toolReply = (...toolCalls) => ({ text: "", toolCalls, truncated: false });
const answer = (text) => ({ text, toolCalls: [], truncated: false });

function events() {
	return {
		changes: [],
		onText() {},
		onToolStart() {},
		onToolEnd() {},
		onApproval: async () => "allow",
		onChanges(changes) {
			this.changes.push(changes);
		},
	};
}

/** Applies diff hunks to `before` and returns the result. */
function patch(before, hunks) {
	const lines = before ? before.split("\n") : [];
	if (lines[lines.length - 1] === "") lines.pop();
	const out = [];
	let at = 0;
	for (const hunk of hunks) {
		const start = Number(hunk.header.match(/-(\d+)/)[1]) - 1;
		const from = Math.max(start, 0);
		out.push(...lines.slice(at, from));
		at = from;
		for (const line of hunk.lines) {
			if (line.type !== "+") {
				expect(lines[at]).toBe(line.text);
				at++;
			}
			if (line.type !== "-") out.push(line.text);
		}
	}
	out.push(...lines.slice(at));
	return out;
}

describe("agent multi-file review", () => {
	beforeEach(() => {
		disk.clear();
		state.replies = [];
		state.sent = [];
		globalThis.editorManager = { getFile: () => null };
	});

	it("collects every file one task changed, with a diff for each", async () => {
		disk.set("file:///w/app.js", "a\nb\nc\n");
		disk.set("file:///w/old.css", "body{}\n");
		state.replies = [
			toolReply(
				call("1", "write_file", { path: "src/new.js", content: "export {}\n" }),
				call("2", "edit_file", {
					path: "app.js",
					old_text: "b",
					new_text: "B",
				}),
			),
			toolReply(
				call("3", "edit_file", {
					path: "app.js",
					old_text: "c",
					new_text: "C\nD",
				}),
				call("4", "delete_path", { path: "old.css" }),
			),
			answer("Done"),
		];
		const agent = new Agent();
		const ev = events();
		await agent.run("change things", ev, new AbortController().signal);
		expect(ev.changes).toHaveLength(1);
		const set = ev.changes[0];
		expect(set.files.map((file) => file.path).sort()).toEqual([
			"app.js",
			"old.css",
			"src/new.js",
		]);
		const app = set.get("file:///w/app.js");
		expect(app.before).toBe("a\nb\nc\n");
		expect(app.after).toBe("a\nB\nC\nD\n");
		expect(set.stats()).toEqual({ files: 3, added: 4, removed: 3 });
		const { hunks } = diffLines(app.before, app.after);
		expect(hunks[0].lines).toEqual([
			{ type: " ", text: "a" },
			{ type: "-", text: "b" },
			{ type: "-", text: "c" },
			{ type: "+", text: "B" },
			{ type: "+", text: "C" },
			{ type: "+", text: "D" },
		]);
	});

	it("undoes all files back to the start of the task", async () => {
		disk.set("file:///w/app.js", "one\n");
		disk.set("file:///w/old.css", "body{}\n");
		state.replies = [
			toolReply(
				call("1", "write_file", { path: "app.js", content: "two\n" }),
				call("2", "write_file", { path: "app.js", content: "three\n" }),
				call("3", "write_file", { path: "made.txt", content: "x" }),
				call("4", "delete_path", { path: "old.css" }),
			),
			answer("Done"),
		];
		const agent = new Agent();
		const ev = events();
		await agent.run("go", ev, new AbortController().signal);
		const set = ev.changes[0];
		const io = undoIo(workspace);
		for (const file of set.pending) {
			expect((await set.undo(file.url, io)).ok).toBe(true);
		}
		expect(disk.get("file:///w/app.js")).toBe("one\n");
		expect(disk.has("file:///w/made.txt")).toBe(false);
		expect(disk.get("file:///w/old.css")).toBe("body{}\n");
		expect(set.pending).toHaveLength(0);
	});

	it("keeps one file and undoes another", async () => {
		disk.set("file:///w/a.js", "a\n");
		disk.set("file:///w/b.js", "b\n");
		state.replies = [
			toolReply(
				call("1", "write_file", { path: "a.js", content: "A\n" }),
				call("2", "write_file", { path: "b.js", content: "B\n" }),
			),
			answer("Done"),
		];
		const ev = events();
		await new Agent().run("go", ev, new AbortController().signal);
		const set = ev.changes[0];
		set.keep("file:///w/a.js");
		expect((await set.undo("file:///w/b.js", undoIo(workspace))).ok).toBe(true);
		expect(disk.get("file:///w/a.js")).toBe("A\n");
		expect(disk.get("file:///w/b.js")).toBe("b\n");
		expect((await set.undo("file:///w/a.js", undoIo(workspace))).reason).toBe(
			"done",
		);
	});

	it("asks before undoing a file the user changed after the agent", async () => {
		disk.set("file:///w/a.js", "a\n");
		state.replies = [
			toolReply(call("1", "write_file", { path: "a.js", content: "A\n" })),
			answer("Done"),
		];
		const ev = events();
		await new Agent().run("go", ev, new AbortController().signal);
		disk.set("file:///w/a.js", "A\nmine\n");
		const set = ev.changes[0];
		const first = await set.undo("file:///w/a.js", undoIo(workspace));
		expect(first).toMatchObject({ ok: false, reason: "conflict" });
		expect(disk.get("file:///w/a.js")).toBe("A\nmine\n");
		const forced = await set.undo("file:///w/a.js", undoIo(workspace), {
			force: true,
		});
		expect(forced.ok).toBe(true);
		expect(disk.get("file:///w/a.js")).toBe("a\n");
	});

	it("offers the review even when the task fails midway", async () => {
		disk.set("file:///w/a.js", "a\n");
		state.replies = [
			toolReply(call("1", "write_file", { path: "a.js", content: "A\n" })),
		];
		const adapters = await import("agent/adapters");
		adapters.default.mockImplementationOnce(async () => state.replies.shift());
		adapters.default.mockImplementationOnce(async () => {
			throw new Error("502 upstream");
		});
		const ev = events();
		await expect(
			new Agent().run("go", ev, new AbortController().signal),
		).rejects.toThrow(/502/);
		expect(ev.changes[0].files.map((file) => file.path)).toEqual(["a.js"]);
	});

	it("tells the model on the next turn which files the user undid", async () => {
		const agent = new Agent();
		agent.note("the user undid your changes to a.js");
		state.replies = [answer("ok")];
		await agent.run("next", events(), new AbortController().signal);
		expect(state.sent[0].content).toMatch(
			/^\[Kite: the user undid your changes to a\.js\]\n\nnext/,
		);
	});

	it("produces diffs that rebuild the new file", () => {
		let seed = 7;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		for (let round = 0; round < 200; round++) {
			const a = Array.from({ length: Math.floor(random() * 30) }, () =>
				String(Math.floor(random() * 6)),
			);
			const b = a
				.filter(() => random() > 0.25)
				.flatMap((line) => (random() > 0.8 ? [line, "n"] : [line]));
			const before = a.length ? `${a.join("\n")}\n` : "";
			const after = b.length ? `${b.join("\n")}\n` : "";
			const { hunks } = diffLines(before, after);
			expect(patch(before, hunks)).toEqual(b);
		}
	});
});
