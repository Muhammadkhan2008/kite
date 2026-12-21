// @vitest-environment happy-dom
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

import clis from "agentCli/clis";
import runner from "agentCli/runner";
import { looksLikeCode } from "components/terminal/pasteGuard";
import { extractOpenRequests } from "lib/kiteOpen";

const codex = clis.find((cli) => cli.id === "codex");

/** A fake Alpine that runs each script by calling `answer(script)`. */
function fakeAlpine(answer) {
	vi.stubGlobal("Executor", {
		BackgroundExecutor: {
			start: vi.fn(async (script, onEvent) => {
				const { out, code } = answer(script);
				setTimeout(() => {
					if (out) onEvent("stdout", out);
					onEvent("exit", String(code));
				});
				return "id";
			}),
		},
	});
}

afterEach(() => {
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
		fakeAlpine(() => ({ out: "missing\n", code: 0 }));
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

describe("terminal paste guard", () => {
	it("recognises pasted code but not shell commands", () => {
		expect(looksLikeCode(["const age = 5;", "console.log(age)"])).toBe(true);
		expect(looksLikeCode(["age: 20,", "name: 'x'"])).toBe(true);
		expect(looksLikeCode(["cd app", "npm install", "npm start"])).toBe(false);
	});
});
