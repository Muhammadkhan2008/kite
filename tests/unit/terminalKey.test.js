import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "a".repeat(48);
let sent;

beforeEach(() => {
	vi.resetModules();
	sent = [];
	vi.stubGlobal("Bridge", {
		http: {
			sendRequest(url, options, done) {
				sent.push(url);
				done({ status: 200, data: "" });
			},
		},
	});
});

describe("the terminal server's key", () => {
	it("goes with every request to it", async () => {
		vi.stubGlobal("Executor", { terminalKey: vi.fn(async () => KEY) });
		const { loadKey, withKey } = await import("lib/terminalKey");
		await loadKey();
		await loadKey();
		expect(Executor.terminalKey).toHaveBeenCalledTimes(1);
		expect(withKey("ws://127.0.0.1:8767/terminals/5")).toBe(
			`ws://127.0.0.1:8767/terminals/5?key=${KEY}`,
		);
		const { requestStop } = await import("components/terminal/sessionStop");
		await requestStop({ port: 8767, pid: 5 });
		expect(sent).toEqual([
			`http://127.0.0.1:8767/terminals/5/terminate?key=${KEY}`,
		]);
	});

	it("is asked for again while there is none, and left out on iOS", async () => {
		const terminalKey = vi.fn(async () => Promise.reject(new Error("no")));
		vi.stubGlobal("Executor", { terminalKey });
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const { loadKey, withKey } = await import("lib/terminalKey");
		await loadKey();
		expect(withKey("http://127.0.0.1:1/status")).toBe(
			"http://127.0.0.1:1/status",
		);
		terminalKey.mockResolvedValue(KEY);
		await loadKey();
		expect(withKey("http://127.0.0.1:1/status")).toContain(`?key=${KEY}`);
	});

	it("reaches the language servers Kite started, never one the user typed", async () => {
		vi.stubGlobal("Executor", { terminalKey: async () => KEY });
		const urls = [];
		vi.stubGlobal(
			"WebSocket",
			class {
				static OPEN = 1;
				constructor(url) {
					urls.push(url);
				}
				close() {}
			},
		);
		const { loadKey } = await import("lib/terminalKey");
		await loadKey();
		const { createTransport } = await import("cm/lsp/transport");
		const server = (url) => ({
			id: "x",
			transport: { kind: "websocket", url, options: { reconnect: false } },
		});
		const failed = (transport) => transport.ready.catch(() => {});
		const own = createTransport(server(), { dynamicPort: 4000 });
		const typed = createTransport(server("ws://192.168.1.5:9000/"), {});
		failed(own);
		failed(typed);
		expect(urls).toEqual([
			`ws://127.0.0.1:4000/?key=${KEY}`,
			"ws://192.168.1.5:9000/",
		]);
		await own.dispose();
		await typed.dispose();
	});
});
