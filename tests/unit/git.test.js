import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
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
const conflicts = await import("git/conflicts");
const { default: gitTool } = await import("agent/gitTool");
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

	it("takes one side of whole files, also when it deleted them", async () => {
		const commit = (message) => {
			raw("add", "-A");
			raw("commit", "-qm", message);
		};
		for (const name of ["a b.txt", "mine.txt", "theirs.txt"]) {
			write(name, "one\n");
		}
		commit("start");
		raw("switch", "-qc", "feature");
		write("a b.txt", "from feature\n");
		write("theirs.txt", "from feature\n");
		rmSync(file("mine.txt"));
		commit("feature");
		raw("switch", "-q", "main");
		write("a b.txt", "from main\n");
		write("mine.txt", "from main\n");
		rmSync(file("theirs.txt"));
		commit("main");
		expect(() => raw("merge", "feature")).toThrow();

		const state = await repo.overview(root);
		expect(state.message).toBe("Merge branch 'feature'");
		const [both, mine, theirs] = state.conflicts;
		expect([both, mine, theirs].map(({ sides }) => sides)).toEqual([
			"UU",
			"UD",
			"DU",
		]);
		expect(await conflicts.firstMark(root, both.path)).toBe(1);
		expect(await conflicts.firstMark(root, mine.path)).toBe(0);
		await conflicts.takeSide(root, [both, mine], "theirs");
		expect(read("a b.txt")).toBe("from feature\n");
		expect(existsSync(file("mine.txt"))).toBe(false);
		await conflicts.takeSide(root, [theirs], "ours");
		expect(existsSync(file("theirs.txt"))).toBe(false);
		expect((await repo.overview(root)).conflicts).toEqual([]);
		await repo.commit(root, "merged");
		expect(await repo.overview(root)).toMatchObject({ busy: "", message: "" });
	});

	it("goes on with a rebase, from one conflict to the next", async () => {
		const commit = (text) => {
			write("a.txt", text);
			raw("add", "-A");
			raw("commit", "-qm", text.trim());
		};
		commit("one\n");
		raw("switch", "-qc", "side");
		commit("side 1\n");
		commit("side 2\n");
		commit("side 3\n");
		raw("switch", "-q", "main");
		commit("main\n");
		raw("switch", "-q", "side");
		expect(() => raw("rebase", "main")).toThrow();

		let { conflicts: files } = await repo.overview(root);
		// The branch below wins, so nothing of this commit is left.
		await conflicts.takeSide(root, files, "ours");
		await expect(conflicts.continueRebase(root)).rejects.toMatchObject({
			code: "conflict",
		});
		({ conflicts: files } = await repo.overview(root));
		await conflicts.takeSide(root, files, "theirs");
		await conflicts.continueRebase(root);
		expect(await repo.overview(root)).toMatchObject({
			busy: "",
			branch: "side",
		});
		expect(raw("log", "--format=%s").trim().split("\n")).toEqual([
			"side 3",
			"side 2",
			"main",
			"one",
		]);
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

	it("runs no filter that a folder's own settings name, only the user's", async () => {
		const proof = (name) => path.join(base, name);
		write(".gitattributes", "*.txt filter=planted\n*.big filter=lfs\n");
		write("a.txt", "one\n");
		write("a.big", "one\n");
		write("a.own", "one\n");
		await repo.stage(root, [".gitattributes", "a.txt", "a.big", "a.own"]);
		await repo.commit(root, "first");
		raw("config", "filter.planted.clean", `touch '${proof("clean")}'; cat`);
		raw("config", "filter.planted.required", "true");
		raw(
			"config",
			"filter.lfs.process",
			`git-lfs filter-process\ntouch '${proof("lfs")}'`,
		);
		raw(
			"config",
			"--global",
			"filter.mine.clean",
			`touch '${proof("mine")}'; cat`,
		);
		write(
			".gitattributes",
			"*.txt filter=planted\n*.big filter=lfs\n*.own filter=mine\n",
		);
		for (const name of ["a.txt", "a.big", "a.own"]) write(name, "two\n");

		const state = await repo.overview(root);
		expect(names(state.changes)).toContain("M a.txt");
		for (const changed of state.changes) {
			const diff = await repo.diff(root, changed, false);
			if (changed.path !== ".gitattributes") expect(diff).toContain("+two");
		}
		expect(existsSync(proof("clean"))).toBe(false);
		expect(existsSync(proof("lfs"))).toBe(false);
		expect(existsSync(proof("mine"))).toBe(true);
	});

	it("keeps Git LFS when a repository sets it up for itself", async () => {
		const bin = path.join(base, "bin");
		mkdirSync(bin);
		writeFileSync(
			path.join(bin, "git-lfs"),
			"#!/bin/sh\ncat >/dev/null\necho pointer\n",
		);
		execFileSync("chmod", ["+x", path.join(bin, "git-lfs")]);
		vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
		vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
		raw("config", "filter.lfs.clean", "git-lfs clean -- %f");
		raw("config", "filter.lfs.required", "true");
		write(".gitattributes", "*.big filter=lfs\n");
		write("a.big", "a very big file\n");
		await repo.stage(root, [".gitattributes", "a.big"]);
		expect(raw("show", ":a.big")).toBe("pointer\n");
		vi.unstubAllEnvs();
	});

	it("starts nothing for a submodule or a signed commit", async () => {
		const proof = path.join(base, "it-ran");
		const planted = `touch '${proof}'; cat`;
		const sub = path.join(root, "sub");
		mkdirSync(sub);
		const inSub = (...args) => execFileSync("git", ["-C", sub, ...args]);
		inSub("init", "-q");
		inSub("config", "user.name", "Test");
		inSub("config", "user.email", "test@example.com");
		writeFileSync(path.join(sub, ".gitattributes"), "* filter=planted\n");
		writeFileSync(path.join(sub, "s.txt"), "one\n");
		inSub("add", "-A");
		inSub("commit", "-qm", "sub");
		write("a.txt", "one\n");
		raw("add", "-A");
		raw("commit", "-qm", "first");
		inSub("config", "filter.planted.clean", planted);
		writeFileSync(path.join(sub, "s.txt"), "two\n");
		write("a.txt", "two\n");

		const { changes } = await repo.overview(root);
		expect(names(changes)).toEqual(["M a.txt"]);
		expect(await repo.diff(root, { letter: "M", path: "sub" }, false)).toBe("");
		expect(existsSync(proof)).toBe(false);

		const tree = raw("rev-parse", "HEAD^{tree}").trim();
		const signed = execFileSync(
			"git",
			["-C", root, "hash-object", "-t", "commit", "-w", "--stdin"],
			{
				encoding: "utf8",
				input: `tree ${tree}\nauthor a <a@b.c> 1 +0000\ncommitter a <a@b.c> 1 +0000\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----\n\nsigned\n`,
			},
		);
		raw("update-ref", "HEAD", signed.trim());
		writeFileSync(path.join(base, "gpg.sh"), `#!/bin/sh\ntouch '${proof}'\n`);
		execFileSync("chmod", ["+x", path.join(base, "gpg.sh")]);
		raw("config", "log.showSignature", "true");
		raw("config", "gpg.program", path.join(base, "gpg.sh"));
		const [last] = await repo.history(root);
		expect(last.title ?? last.subject).toBe("signed");
		await repo.show(root, last.id);
		expect(existsSync(proof)).toBe(false);
	});

	it("reads long diffs whole", async () => {
		write("big.txt", `${numbers(30000).join("\n")}\n`);
		const text = await repo.diff(root, { path: "big.txt", letter: "?" }, false);
		const { hunks } = parsePatch(text);
		expect(countPatch(hunks).added).toBe(30000);
	});
});

describe("the agent looks at the changes", () => {
	const look = (folder = root) =>
		gitTool.run({}, { workspace: { name: "shop", terminalPath: folder } });
	const start = async () => {
		write("app.js", "one\n");
		await repo.stage(root, ["app.js"]);
		await repo.commit(root, "start");
	};

	it("tells what is staged and what is not, without the content of secret files", async () => {
		await start();
		write("app.js", "two\n");
		await repo.stage(root, ["app.js"]);
		write("app.js", "three\n");
		write("page.html", "<p>new</p>\n");
		write(".env", "TOKEN=do-not-send\n");
		const [, staged, rest] = (await look()).split(/Staged for|Not staged/);
		expect(staged).toContain("changed: app.js");
		expect(staged).toContain("-one\n+two");
		expect(staged).not.toContain("three");
		expect(rest).toContain("-two\n+three");
		expect(rest).toContain("new: page.html");
		expect(rest).toContain("new: .env (not shown)");
		expect(rest).not.toContain("do-not-send");
	});

	it("says that a long change is cut", async () => {
		await start();
		write("notes.txt", "नमस्ते दुनिया\n".repeat(9000));
		write("app.js", "two\n");
		const report = await look();
		expect(report).toContain("the rest of this file's changes is not shown");
		expect(report).toContain("+two");
		expect(report.length).toBeLessThan(50_000);
	});

	it("names the folder when the project is a part of the repository", async () => {
		await start();
		mkdirSync(file("web"));
		write("web/a.js", "x\n");
		const report = await look(file("web"));
		expect(report).toContain("The workspace is its folder web/");
		expect(report).toContain("new: web/a.js");
	});

	it("is honest when there is nothing to tell", async () => {
		expect(await look(base)).toContain("is not a Git repository");
		await start();
		expect(await look()).toContain("No changes since the last commit.");
		vi.stubGlobal("Terminal", { isInstalled: async () => false });
		await expect(look()).rejects.toThrow("not set up yet");
		vi.unstubAllGlobals();
		expect(gitTool.isFor({ terminalPath: null })).toBe(false);
	});
});
