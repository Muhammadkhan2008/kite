// @vitest-environment happy-dom
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listening = vi.hoisted(() => new Set());
const procs = vi.hoisted(() => new Map());

vi.mock("lib/kiteOpen", () => ({ openRequestReader: () => (text) => text }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		stat: async () => ({ isDirectory: !/\.\w+$/.test(url) }),
		readFile: async () =>
			'<!DOCTYPE html>\n<html lang="ur">\n<h1>नमस्ते سلام</h1>',
	}),
}));

const { default: problems } = await import("preview/problems");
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

const options = (port, command = "npm run dev", project = "shop") => ({
	project,
	projectUrl: `file:///sdcard/${project}`,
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
		const { script } = procs.get(server.handle.id);
		const inner = execFileSync("sh", ["-c", `printf %s ${script.slice(6)}`], {
			encoding: "utf8",
		});
		expect(inner).toContain("cd '/sdcard/shop' || {");
		expect(inner).toContain("export PORT=5173 HOST=127.0.0.1");
	});

	it("finds the server on the port it took instead", async () => {
		listening.add(5180);
		Executor.BackgroundExecutor.start.mockImplementation(
			async (script, onEvent) => {
				const id = `p${++nextId}`;
				procs.set(id, {
					script: "",
					exit: (code) => onEvent("exit", String(code)),
				});
				listening.add(5181);
				for (const line of [
					"Port 5180 is in use, trying another one...",
					"  ➜  Local:   http://localhost:\u001b[1m5181\u001b[22m/",
				]) {
					queueMicrotask(() => onEvent("stdout", line));
				}
				return id;
			},
		);
		listening.delete(5180);
		const { server } = await servers.start(options(5180));
		await ready(server);
		expect(server).toMatchObject({
			status: "ready",
			port: 5181,
			url: "http://127.0.0.1:5181",
		});
		// The same request again finds it, instead of a second copy.
		const again = await servers.start(options(5180));
		expect(again).toMatchObject({ reused: true, server });
		listening.delete(5181);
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
		expect(Executor.BackgroundExecutor.stop).toHaveBeenCalledWith(a.handle.id);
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

	it("launches once when Run is tapped twice at the same time", async () => {
		const [a, b] = await Promise.all([
			servers.start(options(4200)),
			servers.start(options(4200)),
		]);
		expect(a.server).toBe(b.server);
		expect(b.reused).toBe(true);
		expect(Executor.BackgroundExecutor.start).toHaveBeenCalledTimes(1);
	});

	it("blocks Restart and Run while a stop is unconfirmed", async () => {
		const { server } = await servers.start(options(4300));
		await ready(server);
		// The process ignores stop and its listener goes away.
		Executor.BackgroundExecutor.stop.mockImplementation(async () => {
			listening.delete(4300);
			throw new Error("no answer");
		});
		expect(await servers.stop(server.id)).toBe(false);
		expect(server.status).toBe("stop-unconfirmed");
		await expect(servers.restart(server.id)).rejects.toThrow(/did not confirm/);
		await expect(servers.start(options(4300))).rejects.toMatchObject({
			code: "stop-unconfirmed",
		});
		expect(Executor.BackgroundExecutor.start).toHaveBeenCalledTimes(1);
		expect(await servers.check(server.id)).toBe("stop-unconfirmed");
		procs.get(server.handle.id).exit(137);
		expect(await servers.check(server.id)).toBe("stopped");
	}, 15000);

	it("serves static files with the built-in server and UTF-8", async () => {
		const sent = [];
		let handler;
		vi.stubGlobal("CreateServer", (port, onStart) => {
			setTimeout(onStart);
			return {
				setOnRequestHandler: (fn) => {
					handler = fn;
				},
				send: (id, data) => sent.push(data),
				stop: (ok) => ok(),
			};
		});
		vi.stubGlobal("CACHE_STORAGE", "file:///cache");
		const { server } = await servers.start({
			...options(8090),
			kind: "static",
			cwd: null,
		});
		expect(server.status).toBe("ready");
		expect(Executor.BackgroundExecutor.start).not.toHaveBeenCalled();
		await handler({ requestId: "1", path: "/style.css" });
		await handler({ requestId: "2", path: "/../secret" });
		expect(sent[0]).toMatchObject({
			status: 200,
			path: "file:///sdcard/shop/style.css",
			headers: { "Content-Type": "text/css; charset=utf-8" },
		});
		expect(sent[1].status).toBe(403);
		for (const path of ["/.env", "/a/.git/config", "/release.keystore"]) {
			await handler({ requestId: "s", path });
			expect(sent.pop(), path).toMatchObject({ status: 403 });
		}
		const headers = { host: "evil.example:8090" };
		await handler({ requestId: "h", path: "/style.css", headers });
		expect(sent.pop().status).toBe(403);
		expect(server.log.at(-1)).toContain("evil.example");
		await handler({ requestId: "3", path: "/" });
		expect(sent[2]).toMatchObject({
			status: 200,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
		expect(sent[2].body).toMatch(
			/^<!DOCTYPE html>\n<html lang="ur"><head><script/,
		);
		expect(sent[2].body).toContain("<h1>नमस्ते سلام</h1>");
		await handler({
			requestId: "4",
			path: "/__kite_problem",
			query: encodeURIComponent(
				'{"message":"boom","page":"/","file":"/app.js","line":2,"column":1}',
			),
		});
		expect(problems.list).toEqual([
			expect.objectContaining({
				root: "file:///sdcard/shop",
				path: "app.js",
				line: 2,
			}),
		]);
		await handler({ requestId: "5", path: "/index.html" });
		expect(problems.list).toEqual([]);
		expect(await servers.stop(server.id)).toBe(true);
	});

	it("sees that a port is taken by a program that says nothing", async () => {
		fetch.mockImplementation(
			(_url, { signal }) =>
				new Promise((_resolve, reject) => {
					signal.addEventListener("abort", () => reject(signal.reason));
				}),
		);
		await expect(servers.start(options(8300))).rejects.toMatchObject({
			code: "port-busy",
		});
	});

	it("does not leave a card on starting when the port cannot be opened", async () => {
		let taken = false;
		vi.stubGlobal("CreateServer", (_port, onStart, onError) => {
			setTimeout(() => (taken ? onError("EADDRINUSE") : onStart()));
			return { setOnRequestHandler: () => {}, stop: (ok) => ok() };
		});
		const statics = { ...options(8301), kind: "static", cwd: null };
		const { server } = await servers.start(statics);
		await servers.stop(server.id);
		taken = true;
		await expect(servers.start(statics)).rejects.toMatchObject({
			code: "port-busy",
		});
		expect(server.status).toBe("stopped");
		expect(server.log.at(-1)).toMatch(/Could not open port 8301/);
	});

	it("uses the newly picked port when a stopped task runs again", async () => {
		const { server } = await servers.start(options(8173));
		await ready(server);
		expect(await servers.stop(server.id)).toBe(true);
		const again = await servers.start(options(8260));
		expect(again.reused).toBe(false);
		expect(again.server.port).toBe(8260);
		expect(again.server.url).toBe("http://127.0.0.1:8260");
		const scripts = Executor.BackgroundExecutor.start.mock.calls.map(
			([script]) => script,
		);
		expect(scripts.at(-1)).toContain("PORT=8260");
		await ready(again.server);
		expect(listening.has(8260)).toBe(true);
	}, 15000);

	it("moves a running task to a new port instead of reusing the old one", async () => {
		const { server } = await servers.start(options(8174));
		await ready(server);
		const moved = await servers.start(options(8175));
		expect(moved.reused).toBe(false);
		expect(moved.server.url).toBe("http://127.0.0.1:8175");
		await ready(moved.server);
		expect(listening.has(8174)).toBe(false);
		expect(listening.has(8175)).toBe(true);
	}, 15000);

	it("starts static files on the port picked after the old one got busy", async () => {
		const ports = [];
		vi.stubGlobal("CreateServer", (port, onStart) => {
			ports.push(port);
			setTimeout(onStart);
			return {
				setOnRequestHandler() {},
				send() {},
				stop: (ok) => ok(),
			};
		});
		const statics = (port) => ({ ...options(port), kind: "static", cwd: null });
		const { server } = await servers.start(statics(8290));
		expect(await servers.stop(server.id)).toBe(true);
		listening.add(8290);
		await expect(servers.start(statics(8290))).rejects.toMatchObject({
			code: "port-busy",
		});
		const { server: next } = await servers.start(statics(8291));
		expect(ports).toEqual([8290, 8291]);
		expect(next.url).toBe("http://127.0.0.1:8291");
	});
});

describe("agent server tools", () => {
	const ctx = (name) => ({
		workspace: {
			url: `file:///sdcard/${name}`,
			name,
			terminalPath: `/sdcard/${name}`,
		},
	});
	const tool = async (name) =>
		(await import("agent/serverTools")).default.find((t) => t.name === name);

	it("keep each project to its own servers", async () => {
		const a = (await servers.start(options(4400, "npm run dev", "A"))).server;
		await ready(a);
		const list = await (await tool("list_servers")).run({}, ctx("B"));
		expect(list).not.toMatch(/4400/);
		const refused = await (await tool("stop_server")).run(
			{ port: 4400 },
			ctx("B"),
		);
		expect(refused).toMatch(/another project/);
		expect(a.status).toBe("ready");
		const stopped = await (await tool("stop_server")).run(
			{ port: 4400 },
			ctx("A"),
		);
		expect(stopped).toMatch(/Stopped/);
		expect(a.status).toBe("stopped");
	});
});
