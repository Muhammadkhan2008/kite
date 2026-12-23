// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const select = vi.hoisted(() => vi.fn());
const run = vi.hoisted(() => vi.fn());
vi.mock("dialogs/select", () => ({ default: select }));
vi.mock("components/terminalPanel", () => ({ default: { run } }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("lib/storageAccess", () => ({ default: vi.fn() }));
vi.mock("agent/workspace", () => ({
	toTerminalPath: (uri) =>
		uri.startsWith("file:///storage/")
			? decodeURIComponent(uri.slice("file://".length))
			: null,
}));

const {
	default: runFileInTerminal,
	chooseJsTarget,
	runsInTerminal,
} = await import("lib/codeRunner");

beforeEach(() => {
	localStorage.clear();
	vi.clearAllMocks();
});

describe("running a .js file", () => {
	it("asks for Node or the browser and offers the last answer first", async () => {
		expect(runsInTerminal("app.js")).toBe(false);
		select.mockResolvedValueOnce("node");
		expect(await chooseJsTarget()).toBe("node");
		expect(select.mock.calls[0][1].map((it) => it.value)).toEqual([
			"node",
			"browser",
		]);
		expect(select.mock.calls[0][2].default).toBe("browser");

		select.mockResolvedValueOnce("browser");
		await chooseJsTarget();
		expect(select.mock.calls[1][2].default).toBe("node");
	});

	it("does nothing, and remembers nothing, when the question is closed", async () => {
		select.mockResolvedValueOnce(undefined);
		expect(await chooseJsTarget()).toBeUndefined();
		expect(localStorage.getItem("kite.run.js")).toBeNull();
	});
});

describe("running a file in the terminal", () => {
	it("enters the file's folder and asks before it downloads the language", async () => {
		const uri = "file:///storage/emulated/0/my%20app/it's.py";
		await runFileInTerminal({ filename: "it's.py", uri });
		const [command] = run.mock.calls[0];
		expect(command).toContain("cd '/storage/emulated/0/my app' && ");
		expect(command).toContain("python3 'it'\\''s.py'");
		expect(command).toMatch(/Download the Alpine package "python3" now\?/);
	});

	it("gets Kotlin without a package that Alpine does not have", async () => {
		const uri = "file:///storage/emulated/0/a.kt";
		await runFileInTerminal({ filename: "a.kt", uri });
		const [command] = run.mock.calls[0];
		expect(command).not.toContain("apk add kotlin");
		expect(command).toMatch(/Download Kotlin [\d.]+ .+ "openjdk17-jdk" now\?/);
		expect(command).toContain("sh /usr/local/share/kite-apk/kotlin.sh");
	});

	it("says that there is no Dart instead of offering a download", async () => {
		const uri = "file:///storage/emulated/0/a.dart";
		await runFileInTerminal({ filename: "a.dart", uri });
		const [command] = run.mock.calls[0];
		expect(command).toContain("Alpine Linux has no package for it");
		expect(command).not.toContain("apk add");
		expect(command).toContain("dart run 'a.dart'");
	});

	it("runs nothing for a file the terminal cannot reach", async () => {
		await runFileInTerminal({ filename: "a.py", uri: "sftp://host/a.py" });
		expect(run).not.toHaveBeenCalled();
	});
});
