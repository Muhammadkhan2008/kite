// @vitest-environment happy-dom
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listening = vi.hoisted(() => new Set());
const procs = vi.hoisted(() => new Map());

vi.mock("lib/kiteOpen", () => ({ openRequestReader: () => (text) => text }));
vi.mock("fileSystem", () => ({ default: vi.fn() }));

const { default: servers } = await import("runPanel/servers");
const { serverPort } = await import("runPanel/tasks");

let nextId = 0;

beforeEach(() => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url) => {
			const port = Number(new URL(url).port);
			if (!listening.has(port)) throw new TypeError("refused");
			return {};
		}),
	);
	vi.stubGlobal("Executor", {
		BackgroundExecutor: {
			start: vi.fn(async (script, onEvent) => {
				const id = `p${++nextId}`;
				procs.set(id, {
					script,
					exit: (code) => onEvent("exit", String(code)),
				});
				const port = script.match(/PORT=(\d+)/)?.[1];
				if (port) setTimeout(() => listening.add(Number(port)), 5);
				return id;
			}),
			stop: vi.fn(async (id) => {
				const proc = procs.get(id);
				const port = proc.script.match(/PORT=(\d+)/)?.[1];
				listening.delete(Number(port));
				proc.exit(143);
			}),
		},
	});
});

afterEach(async () => {
	for (const server of servers.list()) {
		await servers.stop(server.id);
		servers.remove(server.id);
	}
	listening.clear();
	vi.unstubAllGlobals();
});

const options = (port, command = "npm run dev") => ({
	project: "shop",
	cwd: "/sdcard/shop",
	command,
	port,
});

async function ready(server) {
	for (let i = 0; i < 40 && server.status !== "ready"; i++) {
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return server;
}

describe("Run panel servers", () => {
	it("starts in the project folder and reports ready on loopback", async () => {
		const { server } = await servers.start(options(5173));
		expect(server.url).toBe("http://127.0.0.1:5173");
		await ready(server);
		expect(server.status).toBe("ready");
		const { script } = procs.get(server.processId);
		const inner = execFileSync("sh", ["-c", `printf %s ${script.slice(6)}`], {
			encoding: "utf8",
		});
		expect(inner).toContain("cd '/sdcard/shop' || {");
		expect(inner).toContain("export PORT=5173 HOST=127.0.0.1");
	});

	it("reuses the healthy server when run twice", async () => {
		const first = await servers.start(options(5174));
		await ready(first.server);
		const second = await servers.start(options(5174));
		expect(second.reused).toBe(true);
		expect(second.server).toBe(first.server);
		expect(Executor.BackgroundExecutor.start).toHaveBeenCalledTimes(1);
	});

	it("reports a port held by another program instead of killing it", async () => {
		listening.add(3000);
		await expect(servers.start(options(3000))).rejects.toMatchObject({
			code: "port-busy",
		});
		expect(Executor.BackgroundExecutor.start).not.toHaveBeenCalled();
		expect(await servers.freePort(3000)).toBe(3001);
	});

	it("stops only the chosen server through its own handle", async () => {
		const a = (await servers.start(options(4000, "npm run a"))).server;
		const b = (await servers.start(options(4001, "npm run b"))).server;
		await ready(a);
		await ready(b);
		expect(await servers.stop(a.id)).toBe(true);
		expect(Executor.BackgroundExecutor.stop).toHaveBeenCalledWith(a.processId);
		expect(a.status).toBe("stopped");
		expect(b.status).toBe("ready");
	});

	it("refuses a project the terminal cannot reach", async () => {
		await expect(
			servers.start({ ...options(4100), cwd: null }),
		).rejects.toThrow(/not reachable/);
	});

	it("guesses the port of common dev scripts", () => {
		expect(serverPort("dev", "vite")).toBe(5173);
		expect(serverPort("start", "next start -p 4000")).toBe(4000);
		expect(serverPort("build", "tsc")).toBe(0);
	});
});
