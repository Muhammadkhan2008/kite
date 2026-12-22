// @vitest-environment happy-dom
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("ai/config", () => ({
	default: {
		getKey: vi.fn(),
		hasKey: vi.fn(),
		activeProvider: vi.fn(() => ({ id: "openai" })),
		value: { models: {} },
	},
}));
vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("components/terminal/loader", () => ({ loadTerminalManager: vi.fn() }));
vi.mock("lib/platform", () => ({ default: {} }));

import clis from "agentCli/clis";
import runner from "agentCli/runner";
import { looksLikeCode } from "components/terminal/pasteGuard";
import { inFolder } from "lib/alpine";
import { extractOpenRequests, openRequestReader } from "lib/kiteOpen";
import { emitLines } from "../phoneProcess";

const codex = clis.find((cli) => cli.id === "codex");

/** A fake Alpine that runs each script by calling `answer(script)`. */
function fakeAlpine(answer) {
	vi.stubGlobal("Executor", {
		BackgroundExecutor: {
			start: vi.fn(async (script, onEvent) => {
				const { out, code } = answer(script);
				setTimeout(() => {
					emitLines(onEvent, "stdout", out || "");
					onEvent("exit", String(code));
				});
				return "id";
			}),
		},
	});
}

/**
 * A fake Alpine that really runs each script with sh, with stub programs
 * (written by the test) first on PATH.
 */
function shellAlpine(programs) {
	const bin = mkdtempSync(join(tmpdir(), "kite-fixture-"));
	for (const [name, body] of Object.entries(programs)) {
		writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
		chmodSync(join(bin, name), 0o755);
	}
	vi.stubGlobal("Executor", {
		BackgroundExecutor: {
			start: vi.fn(async (command, onEvent) => {
				let out = "";
				let code = 0;
				try {
					out = execFileSync("sh", ["-c", command], {
						env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin },
						encoding: "utf8",
						timeout: 10000,
					});
				} catch (error) {
					out = String(error.stdout || "");
					code = error.status ?? 1;
				}
				setTimeout(() => {
					emitLines(onEvent, "stdout", out || "");
					onEvent("exit", String(code));
				});
				return "id";
			}),
		},
	});
	return bin;
}

const fixtures = [];

afterEach(() => {
	for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true });
	localStorage.clear();
	vi.unstubAllGlobals();
});

describe("agent CLI status", () => {
	it("does not record an install whose program fails its version check", async () => {
		fakeAlpine(() => ({
			out: "codex is installed at /usr/bin/codex but does not start\n",
			code: 5,
		}));
		await expect(runner.install(codex, () => {})).rejects.toThrow(
			/exit code 5/,
		);
		expect(runner.isInstalled(codex)).toBe(false);
	});

	it("keeps the installed state when uninstall fails", async () => {
		localStorage.setItem("kite.agentCli.installed", JSON.stringify(["codex"]));
		fakeAlpine(() => ({ out: "codex is still installed\n", code: 6 }));
		await expect(runner.uninstall(codex, () => {})).rejects.toThrow(
			/Could not remove/,
		);
		expect(runner.isInstalled(codex)).toBe(true);
	});

	it("reconciles the saved state with the Alpine file system", async () => {
		localStorage.setItem("kite.agentCli.installed", JSON.stringify(["codex"]));
		fakeAlpine(() => ({ out: "", code: 4 }));
		expect(await runner.verify(codex)).toBe(false);
		expect(runner.isInstalled(codex)).toBe(false);
	});

	it("refuses a project the terminal cannot reach", () => {
		expect(() =>
			runner.projectPath({ name: "saf", terminalPath: null }),
		).toThrow(/not reachable/);
		expect(runner.projectPath({ name: "p", terminalPath: "/sdcard/p" })).toBe(
			"/sdcard/p",
		);
	});

	it("fails a real install whose program exits 42 on --version", async () => {
		fixtures.push(
			shellAlpine({
				apk: "exit 0",
				npm: "exit 0",
				codex: "echo broken; exit 42",
			}),
		);
		const log = [];
		await expect(
			runner.install(codex, (line) => log.push(line)),
		).rejects.toThrow(/exit code 5/);
		expect(log.join("\n")).toMatch(/does not start \(exit 42\)/);
		expect(runner.isInstalled(codex)).toBe(false);
	});

	it("records a real install whose program answers --version", async () => {
		fixtures.push(
			shellAlpine({ apk: "exit 0", npm: "exit 0", codex: "echo codex 1.2.3" }),
		);
		const log = [];
		await runner.install(codex, (line) => log.push(line));
		expect(log.at(-1)).toMatch(/Installed: codex 1\.2\.3/);
		expect(runner.isInstalled(codex)).toBe(true);
	});

	it("keeps the CLI listed when npm uninstall fails with the program gone", async () => {
		localStorage.setItem("kite.agentCli.installed", JSON.stringify(["codex"]));
		fixtures.push(shellAlpine({ npm: "exit 17" }));
		await expect(runner.uninstall(codex, () => {})).rejects.toThrow(
			/exit code 17/,
		);
		expect(runner.isInstalled(codex)).toBe(true);
	});

	it("states what every CLI may do on its own", () => {
		for (const cli of clis) expect(cli.policy.length).toBeGreaterThan(20);
	});
});

describe("kite launcher requests", () => {
	it("takes open requests out of background output", () => {
		const { text, requests } = extractOpenRequests(
			"before\u001b]7777;open;folder;/sdcard/app\u0007after",
		);
		expect(text).toBe("beforeafter");
		expect(requests).toEqual([{ type: "folder", path: "/sdcard/app" }]);
	});
});

describe("kite launcher requests split across output chunks", () => {
	it("holds a partial request until the rest arrives", () => {
		const seen = [];
		const read = openRequestReader((result) => seen.push(result));
		const first = read("a\u001b]7777;open;fo");
		expect(first).toBe("a");
		expect(seen).toHaveLength(0);
		expect(read("lder;/sdcard/app\u0007b")).toBe("b");
		expect(seen).toHaveLength(1);
	});
});

describe("kite launcher requests split anywhere", () => {
	it("finds the request at every split point, including inside the marker", () => {
		const request = "a\u001b]7777;open;folder;/tmp/QA\u0007b";
		for (let cut = 1; cut < request.length; cut++) {
			const seen = [];
			const read = openRequestReader((result) => seen.push(result));
			const text = read(request.slice(0, cut)) + read(request.slice(cut));
			expect(seen, `split at ${cut}`).toHaveLength(1);
			expect(text).toBe("ab");
		}
	});
});

describe("project commands", () => {
	const bash = (script) =>
		execFileSync("bash", ["-c", script], { encoding: "utf8" });

	it("runs nothing when the project folder is missing", () => {
		const out = execFileSync(
			"bash",
			["-c", `${inFolder("echo RAN", "/no/such/folder")} 2>&1`],
			{ encoding: "utf8" },
		);
		expect(out).not.toMatch(/RAN/);
		expect(out).toMatch(/could not open \/no\/such\/folder/);
	});

	it("runs in the project folder when it exists", () => {
		expect(bash(inFolder("pwd", "/tmp")).trim()).toBe("/tmp");
	});
});

describe("terminal paste guard", () => {
	it("recognises pasted code but not shell commands", () => {
		expect(looksLikeCode(["const age = 5;", "console.log(age)"])).toBe(true);
		expect(looksLikeCode(["age: 20,", "name: 'x'"])).toBe(true);
		expect(looksLikeCode(["cd app", "npm install", "npm start"])).toBe(false);
	});
});
