import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let base;
let home;
const children = new Map();

/** A real shell with real Git; Kite's folder is a temporary one. */
function start(script, onOutput) {
	const child = spawn("sh", ["-c", script.replaceAll("/public", home)], {
		env: { ...process.env, HOME: base, PATH: `${base}:${process.env.PATH}` },
		detached: true,
	});
	const id = String(child.pid);
	children.set(id, child);
	// Like Android, which hands over a line at a time and takes "\r" as an end.
	const read = (data) => {
		for (const line of String(data).split(/[\r\n]+/)) {
			if (line) onOutput(`${line}\n`);
		}
	};
	child.stdout.on("data", read);
	child.stderr.on("data", read);
	const done = new Promise((resolve) => child.on("close", resolve));
	return { id, done };
}

vi.mock("lib/alpine", () => ({
	quote: (value) => `'${String(value).replaceAll("'", `'"'"'`)}'`,
	start: async (...args) => start(...args),
	stop: async (id) => {
		process.kill(-children.get(id).pid, "SIGKILL");
		return true;
	},
	capture: async (script) => {
		let output = "";
		const { done } = start(script, (text) => {
			output += text;
		});
		return { code: await done, output };
	},
}));

const { addressOf, nameOf } = await import("git/address");
const { default: clone, freeName, ownRepos } = await import("git/clone");

beforeEach(() => {
	base = mkdtempSync(path.join(tmpdir(), "kite-clone-"));
	home = path.join(base, "home");
	mkdirSync(home);
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

describe("the address of a repository", () => {
	it("is read in the forms people have at hand", () => {
		const kite = "https://github.com/cli/cli";
		for (const input of [
			"cli/cli",
			" https://github.com/cli/cli.git ",
			"github.com/cli/cli/",
			"https://github.com/cli/cli/tree/trunk/pkg?tab=readme#start",
			"git clone https://github.com/cli/cli.git",
		]) {
			expect(addressOf(input), input).toBe(kite);
		}
		for (const address of [
			"git@github.com:cli/cli.git",
			"ssh://git@example.com:2222/a/b.git",
			"https://gitlab.com/group/part/project",
			"http://192.168.1.5:3000/me/app.git",
		]) {
			expect(addressOf(address)).toBe(address);
		}
	});

	it("is nothing that Git would run or read from the phone", () => {
		for (const input of [
			"",
			"not a repo",
			"ext::sh -c id",
			"file:///data/secret",
			"--upload-pack=id",
			"../..",
			"a/..",
			"https://github.com/a b",
			"https://github.com/a/b c",
			"https://example.com/a;id",
			"https://example.com/$(id)",
		]) {
			expect(addressOf(input), input).toBeNull();
		}
	});

	it("gives the folder its name", () => {
		expect(nameOf("https://github.com/cli/cli")).toBe("cli");
		expect(nameOf("git@example.com:tool.git")).toBe("tool");
		expect(nameOf("https://github.com/me/.github")).toBe(".github");
		expect(nameOf("https://example.com/my%20app")).toBe("my-20app");
		expect(nameOf("https://example.com/..")).toBe("project");
	});
});

describe("clone", () => {
	const options = () => ({
		onProgress: vi.fn(),
		signal: new AbortController().signal,
	});

	function server() {
		const root = path.join(base, "server");
		mkdirSync(root);
		writeFileSync(path.join(root, "a.txt"), "hello\n");
		const run = (...args) =>
			execFileSync(
				"git",
				["-c", "user.name=T", "-c", "user.email=t@t", ...args],
				{
					cwd: root,
				},
			);
		run("init", "-q");
		run("add", ".");
		run("commit", "-qm", "first");
		return `file://${root}`;
	}

	it("puts the project in Kite's folder and tells how far it is", async () => {
		const seen = options();
		expect(await clone(server(), "app", seen)).toBe("/public/app");
		expect(readFileSync(path.join(home, "app/a.txt"), "utf8")).toBe("hello\n");
		expect(readdirSync(home)).toEqual(["app"]);
		expect(seen.onProgress).toHaveBeenCalledWith(
			expect.stringMatching(/^Downloading 100%/),
		);
	});

	it("says why it failed, and leaves nothing behind", async () => {
		const missing = clone(`file://${base}/missing`, "app", options());
		await expect(missing).rejects.toThrow(/^fatal: .*(repository|exist)/);
		expect(readdirSync(home)).toEqual([]);
	});

	it("knows a server that wants a sign-in", async () => {
		writeFileSync(
			path.join(base, "git"),
			"#!/bin/sh\necho \"Cloning into 'app'...\" >&2\necho \"fatal: could not read Username for 'https://github.com': terminal prompts disabled\" >&2\nexit 128\n",
			{ mode: 0o755 },
		);
		await expect(
			clone("https://github.com/me/private", "app", options()),
		).rejects.toMatchObject({ code: "sign-in" });
	});

	it("can be stopped, also before it began", async () => {
		writeFileSync(
			path.join(base, "git"),
			'#!/bin/sh\nfor to; do :; done\nmkdir "$to"\necho "Receiving objects:  45% (45/100), 1.20 MiB | 300.00 KiB/s" >&2\nsleep 30\n',
			{ mode: 0o755 },
		);
		const work = new AbortController();
		const onProgress = vi.fn(() => work.abort());
		const { signal } = work;
		const url = "https://github.com/me/app";
		expect(await clone(url, "app", { onProgress, signal })).toBeNull();
		expect(onProgress).toHaveBeenCalledWith("Downloading 45%, 1.20 MiB");
		expect(readdirSync(home)).toEqual([]);
		expect(await clone(url, "app", { onProgress, signal })).toBeNull();
		expect(readdirSync(home)).toEqual([]);
	});

	it("clears what a killed one left, and never writes into a folder", async () => {
		mkdirSync(path.join(home, ".kite-clone-1/app"), { recursive: true });
		mkdirSync(path.join(home, "app"));
		writeFileSync(path.join(home, "app/mine.txt"), "mine");
		expect(await freeName("app")).toBe("app-2");
		expect(await freeName("other")).toBe("other");
		await expect(clone(server(), "app", options())).rejects.toThrow();
		expect(readdirSync(home)).toEqual(["app"]);
		expect(readdirSync(path.join(home, "app"))).toEqual(["mine.txt"]);
		expect(existsSync(path.join(home, ".kite-clone-1"))).toBe(false);
	});

	it("lists the user's own repositories only when gh can", async () => {
		const gh = (script) =>
			writeFileSync(path.join(base, "gh"), `#!/bin/sh\n${script}\n`, {
				mode: 0o755,
			});
		gh("echo not signed in >&2; exit 4");
		expect(await ownRepos()).toEqual([]);
		gh(`echo '[{"nameWithOwner":"me/app"}]'`);
		expect(await ownRepos()).toEqual([{ nameWithOwner: "me/app" }]);
	});
});
