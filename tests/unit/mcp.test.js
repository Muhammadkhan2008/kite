import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serve } from "../helpers/mcpServer.mjs";

const SECRET = "kite.mcp.servers";
const PROGRAM = fileURLToPath(
	new URL("../helpers/mcpServer.mjs", import.meta.url),
);
const stored = vi.hoisted(() => new Map());
vi.mock("lib/secrets", () => ({
	SECRETS: { outsideServers: "kite.mcp.servers" },
	default: {
		get: (name) => stored.get(name) ?? null,
		set: async (name, value) => {
			if (value) stored.set(name, value);
			else stored.delete(name);
		},
	},
}));

const { default: outsideTools, closeAll, lookAt } = await import("mcp/index");
const { default: servers } = await import("mcp/servers");

const workspace = { terminalPath: "/tmp" };
const programs = new Map();
const started = [];
const problems = [];
let running = [];
const signal = () => new AbortController().signal;
const tools = (stop = signal()) =>
	outsideTools(workspace, stop, (server, problem) =>
		problems.push(`${server}: ${problem}`),
	);
const use = (list, name, args = {}, stop = signal()) =>
	list.find((it) => it.name.endsWith(name)).run(args, { signal: stop });
const start = async (options) => {
	const server = await serve(options);
	running.push(server);
	return server;
};

beforeEach(() => {
	stored.clear();
	started.length = 0;
	problems.length = 0;
	// The phone's own HTTP client.
	globalThis.system = {
		httpStream: (url, { followRedirects = true, connectTimeout, ...init }) =>
			fetch(url, { ...init, redirect: followRedirects ? "follow" : "manual" }),
	};
	globalThis.Terminal = { isInstalled: async () => true };
	// Android's side: one line at a time, as BackgroundExecutor.java does it.
	globalThis.Executor = {
		BackgroundExecutor: {
			async start(command, onData) {
				started.push(command);
				const child = spawn("sh", ["-c", command]);
				const id = String(started.length);
				programs.set(id, child);
				for (const type of ["stdout", "stderr"]) {
					let rest = "";
					child[type].on("data", (data) => {
						const lines = (rest + data).split("\n");
						rest = lines.pop();
						for (const line of lines) onData(type, line);
					});
				}
				child.on("close", (code) => onData("exit", String(code)));
				return id;
			},
			async write(id, line) {
				programs.get(id).stdin.write(`${line}\n`);
			},
			async stop(id) {
				programs.get(id).kill();
			},
		},
	};
});

afterEach(() => {
	closeAll();
	for (const server of running) server.stop();
	running = [];
});

describe("servers at an address", () => {
	it.each([
		false,
		true,
	])("lists and uses tools (as events: %s)", async (stream) => {
		const server = await start({ stream, token: "abc" });
		await servers.save(
			servers.parse(
				JSON.stringify({
					mcpServers: {
						"my db": {
							url: `${server.url}/mcp`,
							headers: { Authorization: "Bearer abc" },
						},
					},
				}),
			),
		);
		const list = await tools();
		expect(problems).toEqual([]);
		expect(list.map(({ name }) => name)).toEqual(
			["add", "whoami", "fail", "hang", "crash"].map((it) => `mcp_my_db_${it}`),
		);
		expect(list[0]).toMatchObject({
			description: "[my db] Adds two numbers",
			risk: "outside",
			place: new URL(server.url).host,
			parameters: {
				type: "object",
				properties: { a: { type: "integer" }, b: { type: "number" } },
				required: ["a", "b"],
			},
		});
		expect(list[0].parameters).not.toHaveProperty("$schema");
		expect(list[0].title()).toBe("my db: Add numbers");
		expect(await use(list, "add", { a: 2, b: 3 })).toBe("5");
		await expect(use(list, "fail")).rejects.toThrow("no such row");
	});

	it("asks for the list once, not before every message", async () => {
		const server = await start();
		await servers.save([{ name: "a", url: `${server.url}/mcp` }]);
		await tools();
		const count = server.requests.length;
		await tools();
		expect(server.requests).toHaveLength(count);
	});

	it("says hello again when the server forgot the session", async () => {
		const server = await start();
		await servers.save([{ name: "a", url: `${server.url}/mcp` }]);
		const list = await tools();
		server.sessions.clear();
		expect(await use(list, "add", { a: 1, b: 1 })).toBe("2");
	});

	it("stops waiting when the user stops the task, and tells the server", async () => {
		const server = await start();
		await servers.save([{ name: "a", url: `${server.url}/mcp` }]);
		const list = await tools();
		const stop = new AbortController();
		const waiting = use(list, "hang", {}, stop.signal);
		setTimeout(() => stop.abort(), 50);
		await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
		const [{ seen }] = server.sessions.values();
		await vi.waitFor(() =>
			expect(seen.at(-1).method).toBe("notifications/cancelled"),
		);
	});

	it("follows a move on the same server, never to another one", async () => {
		const server = await start();
		const headers = { Authorization: "Bearer secret" };
		await servers.save([{ name: "a", url: `${server.url}/moved`, headers }]);
		expect(await tools()).toHaveLength(5);
		await servers.save([{ name: "a", url: `${server.url}/away`, headers }]);
		expect(await tools()).toEqual([]);
		expect(problems[0]).toMatch(/moved to http:\/\/127\.0\.0\.2:9/);
	});

	it("explains what is wrong and leaves the server alone for a while", async () => {
		const server = await start({ token: "abc" });
		await servers.save([
			{ name: "token", url: `${server.url}/mcp` },
			{ name: "page", url: `${server.url}/page` },
			{ name: "none", url: `${server.url}/nothing` },
		]);
		expect(await tools()).toEqual([]);
		expect(problems.sort()).toEqual([
			expect.stringMatching(/^none: There is no MCP server at this address/),
			expect.stringMatching(/^page: .*does not answer like an MCP server/),
			expect.stringMatching(/^token: The server refused Kite \(401\)/),
		]);
		const count = server.requests.length;
		await tools();
		expect(server.requests).toHaveLength(count);
		expect(problems).toHaveLength(3);
	});

	it("does not use servers that are switched off or removed", async () => {
		const server = await start();
		const one = { name: "a", url: `${server.url}/mcp` };
		await servers.save([one]);
		expect(await tools()).toHaveLength(5);
		await servers.save([{ ...one, enabled: false }]);
		expect(await tools()).toEqual([]);
		await vi.waitFor(() =>
			expect(server.requests.at(-1).method).toBe("DELETE"),
		);
		await servers.remove("a");
		expect(servers.list()).toEqual([]);
		expect(stored.has(SECRET)).toBe(false);
	});
});

describe("servers in the terminal", () => {
	const program = (more = {}) => ({
		name: "local",
		command: process.execPath,
		args: [PROGRAM],
		env: { WHO: 'it\'s "me" $HOME\nand ä' },
		...more,
	});

	it("starts the program in the project and gives it its variables", async () => {
		await servers.save([program()]);
		const list = await tools();
		expect(problems).toEqual([]);
		expect(await use(list, "whoami")).toBe('it\'s "me" $HOME\nand ä in /tmp');
		expect(started).toHaveLength(1);
		expect(started[0]).not.toContain("tok-1");
		expect(started[0]).not.toContain(btoa("tok-1'"));
	});

	it("says what the program said when it cannot start", async () => {
		await servers.save([program({ command: "no-such-program" })]);
		expect(await tools()).toEqual([]);
		expect(problems[0]).toMatch(/The program stopped \(exit code 127\)/);
		expect(problems[0]).toMatch(/not found/);
	});

	it("reports a crash and starts it again for the next question", async () => {
		await servers.save([program()]);
		const list = await tools();
		await expect(use(list, "crash")).rejects.toThrow(/out of memory/);
		expect(await use(list, "add", { a: 4, b: 5 })).toBe("9");
		expect(started).toHaveLength(2);
	});

	it("does not start anything without a terminal", async () => {
		globalThis.Terminal.isInstalled = async () => false;
		await expect(lookAt(program(), workspace, signal())).rejects.toThrow(
			/set up the terminal first/,
		);
		expect(started).toEqual([]);
	});
});

describe("the configuration of other editors", () => {
	it("is read in all its forms", () => {
		const read = (value) => servers.parse(JSON.stringify(value));
		expect(read({ servers: { a: { serverUrl: "https://a.io/mcp" } } })).toEqual(
			[{ name: "a", enabled: true, url: "https://a.io/mcp", headers: {} }],
		);
		expect(
			read({ b: { command: "npx", args: ["-y", 1], disabled: true } }),
		).toEqual([
			{ name: "b", enabled: false, command: "npx", args: ["-y", "1"], env: {} },
		]);
		const [server] = read({ c: { command: "x", args: [], env: { A: "1" } } });
		expect(servers.parse(servers.configOf(server))).toEqual([server]);
	});

	it.each([
		["{", /not valid JSON/],
		["[]", /Expected/],
		["{}", /no server/],
		['{"url": "https://a.io"}', /has no name/],
		['{"a": {"url": "ftp://a.io"}}', /must start with https/],
		['{"a": {"url": "https://a.io", "type": "sse"}}', /old SSE/],
		[
			'{"a": {"command": "x", "env": {"A;rm -rf /": "1"}}}',
			/cannot be the name/,
		],
		[
			'{"a": {"url": "https://a.io", "headers": {"A": "1\\nB: 2"}}}',
			/line break/,
		],
		['{"a": {}}', /expected "url" or "command"/],
	])("is refused with a reason: %s", (text, reason) => {
		expect(() => servers.parse(text)).toThrow(reason);
	});
});
