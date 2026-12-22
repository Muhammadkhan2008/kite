import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { phoneExecutor } from "../phoneProcess";

const { default: shell, git } = await import("git/shell");
const { overview } = await import("git/repo");
const { capture, stream } = await import("lib/alpine");

let folder;
beforeEach(() => {
	folder = mkdtempSync(path.join(tmpdir(), "kite-"));
	vi.stubGlobal("Executor", phoneExecutor());
});
afterEach(() => {
	rmSync(folder, { recursive: true });
	vi.unstubAllGlobals();
});

it("keeps the line breaks of a command's output", async () => {
	expect(await capture("printf 'a.txt\\n\\nb.txt\\n'; exit 4")).toEqual({
		code: 4,
		output: "a.txt\n\nb.txt\n",
	});
	const lines = [];
	await stream("echo one; echo two >&2", (line) => lines.push(line));
	expect(lines).toEqual(["one", "two"]);
});

it("reads a repository through the phone's runner", async () => {
	const run = (...args) => execFileSync("git", ["-C", folder, ...args]);
	run("init", "-q", "-b", "main");
	writeFileSync(path.join(folder, "نوٹ 1.txt"), "hello\n");
	const seen = await overview(folder);
	expect(seen.root).toBe(folder);
	expect(JSON.stringify(seen)).toContain("نوٹ 1.txt");
});

it("brings a large diff back whole", async () => {
	const text = `${"0123456789 abcdef\n".repeat(20_000)}`;
	writeFileSync(path.join(folder, "big.txt"), text);
	const [result] = await shell(folder, ["cat big.txt"]);
	expect(result.out).toBe(text);
	const [, missing] = await shell(folder, ["true", git("status")]);
	expect(missing.err).toMatch(/not a git repository/);
});
