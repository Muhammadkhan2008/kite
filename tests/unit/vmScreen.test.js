import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const vm = vi.hoisted(() => ({ commands: [] }));
vi.mock("vm/remote", () => ({
	capture: async (_vm, command) => {
		vm.commands.push(command);
		return { code: 0, output: "Screen 1280x800, browser: google-chrome" };
	},
}));
vi.mock("lib/alpine", () => ({
	quote: (text) => `'${String(text).replaceAll("'", `'\\''`)}'`,
}));

const { browse, startScreen } = await import("vm/screen");

const TOOLS = ["readlink", "head", "grep", "mv", "setsid", "nohup"];
let folder;
beforeEach(() => {
	folder = mkdtempSync(path.join(tmpdir(), "kite-browser-"));
});
afterEach(() => rmSync(folder, { recursive: true }));

function program(name, text) {
	const file = path.join(folder, name);
	writeFileSync(file, `#!/bin/sh\n${text}\n`);
	chmodSync(file, 0o755);
}

/** What the browser on this machine was started with. */
async function opened(url) {
	program(
		"google-chrome",
		`echo "$@" > ${folder}/new; mv ${folder}/new ${folder}/args`,
	);
	// Not the PATH of this machine: it may have a browser of its own.
	for (const name of TOOLS)
		symlinkSync(
			execFileSync("which", [name], { encoding: "utf8" }).trim(),
			path.join(folder, name),
		);
	execFileSync("/bin/sh", ["-c", browse(url)], { env: { PATH: folder } });
	const args = path.join(folder, "args");
	await vi.waitFor(() => expect(existsSync(args)).toBe(true));
	return readFileSync(args, "utf8").trim();
}

it("opens Chrome without the questions of its first start", async () => {
	program("firefox", 'exec snap run firefox "$@"');
	program("id", "echo 1000");
	const args = await opened("http://localhost/?a=1&b=it's");
	expect(args).toMatch(/^--no-first-run .* http:\/\/localhost\/\?a=1&b=it's$/);
	expect(args).not.toContain("--no-sandbox");
});

it("starts Chrome for root too", async () => {
	program("id", "echo 0");
	expect(await opened("http://localhost/")).toContain("--no-sandbox");
});

it("the script that sets the screen up finds the browser the same way", async () => {
	await startScreen({ id: "vm1" });
	expect(vm.commands[0]).toMatch(/browser\(\) \{[\s\S]+missing=/);
});
