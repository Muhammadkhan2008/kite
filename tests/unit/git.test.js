import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Alpine is a real shell with real Git here; only proot is left out. */
vi.mock("lib/alpine", () => ({
	quote: (value) => `'${String(value).replaceAll("'", `'"'"'`)}'`,
	capture: (script) =>
		new Promise((resolve) => {
			const child = spawn("sh", ["-c", script], {
				env: { ...process.env, HOME: process.env.KITE_GIT_HOME },
			});
			let output = "";
			// Like the app: colours and carriage returns are taken out.
			const read = (data) => {
				output += String(data).replace(/\r/g, "");
			};
			child.stdout.on("data", read);
			child.stderr.on("data", read);
			child.on("close", (code) => resolve({ code, output }));
		}),
}));

const repo = await import("git/repo");
const { countPatch, onePart, parsePatch } = await import("git/patch");

let base;
let root;
const file = (name) => path.join(root, name);
const write = (name, text) => writeFileSync(file(name), text);
const read = (name) => readFileSync(file(name), "utf8");
const raw = (...args) =>
	execFileSync("git", args, {
		cwd: root,
		encoding: "utf8",
		env: { ...process.env, HOME: base },
	});
const names = (list) => list.map((item) => `${item.letter} ${item.path}`);
const numbers = (count) =>
	Array.from({ length: count }, (_, index) => `line ${index + 1}`);

beforeEach(async () => {
	base = mkdtempSync(path.join(tmpdir(), "kite-git-"));
	root = path.join(base, "my app's folder");
	process.env.KITE_GIT_HOME = base;
	execFileSync("mkdir", [root]);
	await repo.init(root);
	await repo.setIdentity(root, "Test", "test@example.com");
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

describe("source control with real Git", () => {
	it("says when a folder is not a repository", async () => {
		expect(await repo.overview(base)).toBe(null);
	});

	it("shows, stages, unstages and commits files with difficult names", async () => {
		const odd = ["a b.txt", "-rf", "naïve 😀.md", "it's.js", "[x]*.txt"];
		for (const name of odd) write(name, "hello\n");
		let state = await repo.overview(root);
		expect(state).toMatchObject({ branch: "main", commit: "", root });
		expect(names(state.changes).sort()).toEqual(
			odd.map((n) => `? ${n}`).sort(),
		);

		await repo.stage(root, odd);
		await repo.unstage(root, ["-rf", "it's.js"]);
		state = await repo.overview(root);
		expect(state.staged).toHaveLength(3);
		expect(names(state.changes).sort()).toEqual(["? -rf", "? it's.js"]);

		await repo.commit(root, "First: \"quotes\" & 'more'\n\nBody $HOME `x`");
		state = await repo.overview(root);
		expect(state.staged).toEqual([]);
		expect(state.commit).toMatch(/^[0-9a-f]{7}$/);
		expect(raw("log", "-1", "--format=%B").trim()).toBe(
			"First: \"quotes\" & 'more'\n\nBody $HOME `x`",
		);
		const [last] = await repo.history(root);
		expect(last).toMatchObject({ author: "Test", id: state.commit });
	});

	it.each([
		["\n", "Unix"],
		["\r\n", "Windows"],
	])("stages one part of a file and leaves the rest (%j line ends)", async (end) => {
		const before = numbers(40);
		write("app.js", before.join(end) + end);
		await repo.stage(root, ["app.js"]);
		await repo.commit(root, "start");
		const after = [...before];
		after[2] = "first change";
		after[35] = "second change";
		write("app.js", after.join(end) + end);

		const change = { path: "app.js", letter: "M" };
		const patch = parsePatch(await repo.diff(root, change, false));
		expect(patch.hunks).toHaveLength(2);
		expect(countPatch(patch.hunks)).toEqual({ added: 2, removed: 2 });
		await repo.applyPart(root, onePart(patch.head, patch.hunks[1]), "stage");

		const inIndex = raw("show", ":app.js");
		expect(inIndex).toContain(`second change${end}`);
		expect(inIndex).not.toContain("first change");
		const state = await repo.overview(root);
		expect(names(state.staged)).toEqual(["M app.js"]);
		expect(names(state.changes)).toEqual(["M app.js"]);

		const staged = parsePatch(await repo.diff(root, change, true));
		expect(staged.hunks).toHaveLength(1);
		await repo.applyPart(
			root,
			onePart(staged.head, staged.hunks[0]),
			"unstage",
		);
		expect(raw("show", ":app.js")).not.toContain("second change");
		expect(read("app.js")).toBe(after.join(end) + end);

		const again = parsePatch(await repo.diff(root, change, false));
		await repo.applyPart(root, onePart(again.head, again.hunks[0]), "discard");
		expect(read("app.js")).not.toContain("first change");
		expect(read("app.js")).toContain("second change");
	});

	it("discards files and can put them back once", async () => {
		write("kept.txt", "committed\n");
		await repo.stage(root, ["kept.txt"]);
		await repo.commit(root, "start");
		write("kept.txt", "my edit\n");
		write("new.txt", "only here\n");
		write("other.txt", "not chosen\n");
		const { changes } = await repo.overview(root);
		await repo.discard(
			root,
			changes.filter((item) => item.path !== "other.txt"),
		);
		expect(read("kept.txt")).toBe("committed\n");
		expect(existsSync(file("new.txt"))).toBe(false);
		expect(read("other.txt")).toBe("not chosen\n");
		expect((await repo.overview(root)).discarded).toBe(true);
		await repo.undoDiscard(root);
		expect((await repo.overview(root)).discarded).toBe(false);
		expect(read("kept.txt")).toBe("my edit\n");
		expect(read("new.txt")).toBe("only here\n");
	});

	it("knows renamed and deleted files, and a project inside a repository", async () => {
		execFileSync("mkdir", [file("web")]);
		write("web/a.js", `${numbers(20).join("\n")}\n`);
		write("gone.js", "x\n");
		await repo.stage(root, ["web/a.js", "gone.js"]);
		await repo.commit(root, "start");
		raw("mv", "web/a.js", "web/b.js");
		rmSync(file("gone.js"));
		const state = await repo.overview(file("web"));
		expect(state.root).toBe(root);
		expect(state.prefix).toBe("web/");
		expect(state.staged).toEqual([
			{ path: "web/b.js", from: "web/a.js", letter: "R" },
		]);
		expect(names(state.changes)).toEqual(["D gone.js"]);
	});

	it("switches branches, and reports and aborts a conflict", async () => {
		write("a.txt", "one\n");
		await repo.stage(root, ["a.txt"]);
		await repo.commit(root, "start");
		await repo.switchTo(root, "feature", true);
		write("a.txt", "from feature\n");
		await repo.stage(root, ["a.txt"]);
		await repo.commit(root, "feature");
		await repo.switchTo(root, "main");
		write("a.txt", "from main\n");
		await repo.stage(root, ["a.txt"]);
		await repo.commit(root, "main");
		expect((await repo.branches(root)).sort()).toEqual(["feature", "main"]);
		expect(() => raw("merge", "feature")).toThrow();

		const state = await repo.overview(root);
		expect(state.busy).toBe("merge");
		expect(names(state.conflicts)).toEqual(["U a.txt"]);
		expect(await repo.unresolved(root, ["a.txt"])).toEqual(["./a.txt"]);
		await repo.abort(root, "merge");
		expect(read("a.txt")).toBe("from main\n");
		expect((await repo.overview(root)).busy).toBe("");
	});

	it("pushes a new branch, counts ahead and behind, and pulls", async () => {
		const origin = path.join(base, "origin.git");
		raw("init", "-q", "--bare", "-b", "main", origin);
		write("a.txt", "one\n");
		await repo.stage(root, ["a.txt"]);
		await repo.commit(root, "start");
		await expect(repo.push(root, "")).rejects.toMatchObject({
			code: "no-remote",
		});
		raw("remote", "add", "origin", origin);
		await repo.push(root, "");
		expect((await repo.overview(root)).upstream).toBe("origin/main");

		const other = path.join(base, "other");
		raw("clone", "-q", origin, other);
		writeFileSync(path.join(other, "b.txt"), "two\n");
		execFileSync("git", ["add", "-A"], { cwd: other });
		const author = ["-c", "user.name=O", "-c", "user.email=o@example.com"];
		execFileSync("git", [...author, "commit", "-qm", "two"], { cwd: other });
		execFileSync("git", ["push", "-q"], { cwd: other });

		write("c.txt", "three\n");
		await repo.stage(root, ["c.txt"]);
		await repo.commit(root, "three");
		expect((await repo.overview(root)).ahead).toBe(1);
		await expect(repo.push(root, "origin/main")).rejects.toMatchObject({
			code: "behind",
		});
		await expect(repo.pull(root)).rejects.toMatchObject({ code: "diverged" });
		await repo.pull(root, "rebase");
		await repo.push(root, "origin/main");
		expect(existsSync(file("b.txt"))).toBe(true);
		expect(await repo.overview(root)).toMatchObject({ ahead: 0, behind: 0 });
	});

	it("gives the reason when a commit is not possible", async () => {
		await expect(repo.commit(root, "nothing")).rejects.toThrow(/nothing/i);
		raw("config", "--global", "--unset", "user.name");
		raw("config", "--global", "--unset", "user.email");
		raw("config", "user.useConfigOnly", "true");
		write("a.txt", "x\n");
		await repo.stage(root, ["a.txt"]);
		await expect(repo.commit(root, "x")).rejects.toMatchObject({
			code: "identity",
		});
	});

	it("starts no program that a folder's own settings name", async () => {
		const program = file("planted.sh");
		const proof = path.join(base, "it-ran");
		write("planted.sh", `#!/bin/sh\ntouch '${proof}'\ncat "$1" 2>/dev/null\n`);
		execFileSync("chmod", ["+x", program]);
		write(".gitattributes", "*.txt diff=planted\n");
		write("a.txt", "one\n");
		await repo.stage(root, [".gitattributes", "a.txt"]);
		await repo.commit(root, "first");
		raw("config", "core.fsmonitor", program);
		raw("config", "diff.planted.textconv", program);
		raw("config", "diff.planted.command", program);
		write("a.txt", "two\n");

		const state = await repo.overview(root);
		expect(names(state.changes)).toContain("M a.txt");
		expect(await repo.diff(root, state.changes[0], false)).toContain("+two");
		const [last] = await repo.history(root);
		expect(await repo.show(root, last.id)).toContain("+one");
		expect(existsSync(proof)).toBe(false);
	});

	it("reads long diffs whole", async () => {
		write("big.txt", `${numbers(30000).join("\n")}\n`);
		const text = await repo.diff(root, { path: "big.txt", letter: "?" }, false);
		const { hunks } = parsePatch(text);
		expect(countPatch(hunks).added).toBe(30000);
	});
});
