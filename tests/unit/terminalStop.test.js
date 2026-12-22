// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const select = vi.hoisted(() => vi.fn());
vi.mock("dialogs/select", () => ({ default: select }));
vi.mock("lib/fonts", () => ({ default: {} }));
vi.mock("lib/settings", () => ({ default: { value: {}, on() {}, off() {} } }));
vi.mock("lib/platform", () => ({ default: {} }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
vi.mock("cm/commandRegistry", () => ({
	executeCommand: vi.fn(),
	getEffectiveKeyBindings: () => ({}),
	getResolvedKeyBindingsVersion: () => 0,
}));
vi.mock("components/terminal/terminalDefaults", () => ({
	DEFAULT_TERMINAL_SETTINGS: {},
	getTerminalSettings: () => ({}),
}));
vi.mock("native/browser", () => ({ default: {} }));
vi.mock("utils/helpers", () => ({ default: {} }));
vi.mock("utils/haptic", () => ({ default: vi.fn() }));
vi.mock("components/terminal/terminalThemeManager", () => ({ default: {} }));
vi.mock("components/terminal/ligatures", () => ({ default: class {} }));

const { requestStop, shellAlive } = await import(
	"components/terminal/sessionStop"
);
const {
	default: guardedPaste,
	preview,
	shellNote,
} = await import("components/terminal/pasteGuard");
const { default: TerminalComponent } = await import(
	"components/terminal/terminal"
);

/** Answers the stop request with `reply` ("ok", a status number or "never"). */
function bridge(reply) {
	const calls = [];
	globalThis.Bridge = {
		http: {
			sendRequest(url, options, ok, fail) {
				calls.push({ url, options });
				if (reply === "never") return;
				if (reply === "ok") ok({ status: 200, data: "" });
				else fail({ status: reply, error: "Server error" });
			},
		},
	};
	return calls;
}

afterEach(() => {
	vi.useRealTimers();
	delete globalThis.Bridge;
	delete globalThis.Executor;
	select.mockReset();
});

describe("stopping a terminal shell", () => {
	it("confirms a stop the server accepted, or a shell it no longer knows", async () => {
		const calls = bridge("ok");
		expect(await requestStop({ port: 8767, pid: "42" })).toEqual({
			stopped: true,
		});
		expect(calls[0].url).toBe("http://127.0.0.1:8767/terminals/42/terminate");
		bridge(404);
		expect((await requestStop({ port: 8767, pid: "42" })).stopped).toBe(true);
	});

	it("does not call a shell stopped that only the server forgot", async () => {
		bridge(404);
		globalThis.Executor = { listAllProcesses: async () => [{ pid: "42" }] };
		const lost = await requestStop({ port: 8767, pid: "42" });
		expect(lost.stopped).toBe(false);
		expect(lost.error).toContain("still runs");
		globalThis.Executor = { listAllProcesses: async () => [{ pid: "7" }] };
		expect((await requestStop({ port: 8767, pid: "42" })).stopped).toBe(true);
	});

	it("reports a failed stop and a stop with no reply", async () => {
		bridge(500);
		const failed = await requestStop({ port: 8767, pid: "42" });
		expect(failed.stopped).toBe(false);
		expect(failed.error).toContain("HTTP 500");

		vi.useFakeTimers();
		bridge("never");
		const waiting = requestStop({ port: 8767, pid: "42" });
		await vi.advanceTimersByTimeAsync(8000);
		expect(await waiting).toEqual({
			stopped: false,
			error: "The terminal server did not reply",
		});
	});

	it("checks Android's process list for a shell", async () => {
		expect(await shellAlive("42")).toBe(null);
		globalThis.Executor = {
			listAllProcesses: async () => [{ pid: 7 }, { pid: 42 }],
		};
		expect(await shellAlive("42")).toBe(true);
		expect(await shellAlive("43")).toBe(false);
	});

	it("terminate() passes the result to the caller and can be retried", async () => {
		const fake = Object.assign(Object.create(TerminalComponent.prototype), {
			pid: "42",
			serverMode: true,
			options: { port: 8767 },
		});
		bridge(500);
		const first = await fake.terminate();
		expect(first.stopped).toBe(false);
		bridge("ok");
		const second = await fake.terminate();
		expect(second).toEqual({ stopped: true });
	});

	it("ends a shell that arrives after its tab closed, without connecting", async () => {
		const calls = bridge("ok");
		const sockets = vi.fn();
		globalThis.WebSocket = sockets;
		const fake = {
			serverMode: true,
			options: { port: 8767 },
			createSession: async () => {
				fake.disposed = true; // the tab closes while the shell starts
				return "12345";
			},
		};
		const error = await TerminalComponent.prototype.connectToSession
			.call(fake)
			.catch((e) => e);
		expect(error.cancelled).toBe(true);
		expect(error.stop).toEqual({ stopped: true });
		expect(calls.map((call) => call.url)).toEqual([
			"http://127.0.0.1:8767/terminals/12345/terminate",
		]);
		expect(sockets).not.toHaveBeenCalled();
	});
});

describe("multi-line paste dialog", () => {
	let pasted;
	beforeEach(() => {
		pasted = [];
	});

	it("names the tab, previews the text and never adds Enter", async () => {
		select.mockResolvedValue("shell");
		const text = "cd app\nnpm install\nnpm start";
		await guardedPaste((value) => pasted.push(value), text, {
			label: "Shell 2",
			waitsForEnter: true,
		});
		const [title, choices] = select.mock.calls[0];
		expect(title).toBe("Paste 3 lines");
		expect(choices[0]).toMatchObject({ text: "Preview", value: undefined });
		expect(choices[0].subText).toBe("cd app\nnpm install\nnpm start");
		expect(choices[1]).toMatchObject({
			value: "shell",
			text: "Paste into terminal",
			subText: "Goes to Shell 2. Nothing runs until you press Enter.",
		});
		expect(pasted).toEqual([text]);
	});

	it("puts the terminal last for code and says lines run at once", async () => {
		select.mockResolvedValue(null);
		await guardedPaste(
			(value) => pasted.push(value),
			"const a = 1;\nlet b = 2;",
		);
		const values = select.mock.calls[0][1].map((choice) => choice.value);
		expect(values).toEqual([undefined, "file", "agent", "shell"]);
		expect(pasted).toEqual([]);
		expect(shellNote({})).toBe("Each line runs as a command when pasted.");
	});

	it("shortens long previews", () => {
		const lines = ["x".repeat(80), "b", "c", "d", "e", "f"];
		const shown = preview(lines).split("\n");
		expect(shown[0]).toBe(`${"x".repeat(60)}…`);
		expect(shown.at(-1)).toBe("… 2 more lines");
	});
});
