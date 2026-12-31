// @vitest-environment happy-dom
import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const LAUNCHER = resolve(
	import.meta.dirname,
	"../../platforms/android/app/src/main/assets/kite.sh",
);
const dir = realpathSync(mkdtempSync(join(tmpdir(), "kite-bridge-")));
const project = join(dir, "my project");
const roots = vi.hoisted(() => []);

vi.mock("fileSystem", async () => {
	const fs = await import("node:fs");
	const plain = (url) => url.replace("file://", "");
	return {
		default: (url) => ({
			exists: async () => fs.existsSync(plain(url)),
			stat: async () => ({
				isDirectory: fs.statSync(plain(url)).isDirectory(),
			}),
			readFile: async () => fs.readFileSync(plain(url), "utf8"),
			writeFile: async (text) => fs.writeFileSync(plain(url), text),
			createFile: async (name, text) =>
				fs.writeFileSync(`${plain(url)}/${name}`, text),
		}),
	};
});
vi.mock("components/terminal/loader", () => ({
	loadTerminalManager: async () => ({
		convertProotPath: (path) => `file://${path}`,
	}),
}));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({
	default: vi.fn((url) => roots.push({ url, $node: { expand: vi.fn() } })),
	addedFolder: roots,
}));
vi.mock("sidebarApps", () => ({ default: { open: vi.fn() } }));
vi.mock("builtins/terminalRunner", () => ({
	default: vi.fn(async () => ({})),
}));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
vi.mock("mcp/index", () => ({ default: vi.fn(async () => []) }));
vi.mock("agent/pageCheck", () => ({
	default: vi.fn(async (url) => ({
		title: "Snake",
		text: url,
		errors: [],
		failed: [],
		steps: [],
		controls: [],
		dialogs: [],
		picture: "data:image/jpeg;base64,/9j/4A==",
	})),
}));

vi.mock("lib/settings", () => ({
	default: { value: { ai: {} }, update: vi.fn(async () => {}) },
}));
vi.mock("utils/helpers", () => ({ default: {} }));
vi.mock("vm/site", async (original) => ({
	...(await original()),
	default: vi.fn(),
}));
vi.mock("cm/lsp/diagnostics", () => ({ getLspDiagnostics: () => [] }));
vi.mock("lib/checkFile", () => ({
	default: vi.fn(async (_url, name) => `No errors or warnings in ${name}.`),
}));

const { default: checkFile } = await import("lib/checkFile");
const { default: openFile } = await import("lib/openFile");
const { default: sidebarApps } = await import("sidebarApps");
const { default: runInTerminal } = await import("builtins/terminalRunner");
const { default: confirm } = await import("dialogs/confirm");
const { default: secrets, SECRETS } = await import("lib/secrets");
const { default: bridge, handle } = await import("bridge");
const { default: outsideTools } = await import("mcp/index");
const { default: servers } = await import("runPanel/servers");
const { default: own } = await import("agent/skills/own");
const { default: settings } = await import("lib/settings");

let server;
const shell = (args, options = {}) =>
	new Promise((settle) => {
		const child = spawn("bash", [LAUNCHER, ...args], {
			cwd: options.cwd || project,
			env: {
				PATH: process.env.PATH,
				HOME: options.home || dir,
				KITE_CONNECTION:
					options.connection ?? join(dir, "alpine/etc/kite-connection"),
				...options.env,
			},
		});
		let out = "";
		let err = "";
		child.stdout.on("data", (data) => (out += data));
		child.stderr.on("data", (data) => (err += data));
		child.on("close", (code) =>
			settle({ code, out: out.trim(), err: err.trim() }),
		);
		child.stdin.end(options.input || "");
	});
const key = () =>
	readFileSync(join(dir, "alpine/etc/kite-connection"), "utf8").split("\n")[1];

beforeAll(async () => {
	mkdirSync(join(dir, "alpine/etc"), { recursive: true });
	mkdirSync(join(project, "src"), { recursive: true });
	writeFileSync(join(project, "src/اردو app.js"), "1\n2\n3\n");
	writeFileSync(join(dir, "kite.sh"), readFileSync(LAUNCHER));
	vi.stubGlobal("DATA_STORAGE", `file://${dir}/shared/`);
	vi.stubGlobal("Bridge", {
		file: {
			dataDirectory: `file://${dir}/`,
			applicationDirectory: `file://${dir}/`,
		},
	});
	vi.stubGlobal("editorManager", {
		files: [],
		activeFile: null,
		editor: { state: { doc: { lines: 3 } }, gotoLine: vi.fn() },
	});
	// What the phone's native web server does with a request.
	vi.stubGlobal("CreateServer", (port, ready) => {
		let onRequest;
		const waiting = new Map();
		server = http.createServer((request, response) => {
			let body = "";
			request.on("data", (data) => (body += data));
			request.on("end", () => {
				const requestId = String(Math.random());
				waiting.set(requestId, response);
				const { url: path, method, headers } = request;
				onRequest({ requestId, path, method, headers, body });
			});
		});
		server.listen(port, "127.0.0.1", ready);
		return {
			setOnRequestHandler: (handler) => (onRequest = handler),
			send(id, { status, body, headers }) {
				waiting.get(id).writeHead(status, headers).end(body);
			},
			stop: () => server.close(),
		};
	});
	await bridge.start();
});

beforeEach(() => {
	roots.length = 0;
	vi.clearAllMocks();
});

afterAll(() => {
	bridge.stop();
	server.closeAllConnections();
	rmSync(dir, { recursive: true, force: true });
});

describe("kite in a terminal", () => {
	it("opens a folder in the explorer as the project", async () => {
		const { code, out } = await shell(["."]);
		expect(code).toBe(0);
		expect(out).toContain("file explorer and is the current project");
		expect(roots[0].url).toBe(`file://${project}`);
		expect(roots[0].$node.expand).toHaveBeenCalled();
		expect(localStorage.getItem("kite.project")).toBe(`file://${project}`);
		// Asked by a program, not typed: the explorer does not cover the screen.
		expect(sidebarApps.open).not.toHaveBeenCalled();
	});

	it("opens a file at a line, with spaces and Urdu in its name", async () => {
		const { code, out } = await shell(["src/اردو app.js:2"]);
		expect(out).toContain("at line 2");
		expect(code).toBe(0);
		expect(openFile).toHaveBeenCalledWith(`file://${project}/src/اردو app.js`, {
			render: true,
		});
		expect(editorManager.editor.gotoLine).toHaveBeenCalledWith(2, 0);
	});

	it("says what is wrong and fails when a path is missing or not the user's", async () => {
		const missing = await shell(["nope.txt"]);
		expect(missing.code).toBe(1);
		expect(missing.err).toContain("nope.txt does not exist");
		const system = await shell(["/etc/passwd"]);
		expect(system.code).toBe(1);
		expect(system.err).toContain("not one of the user's folders");
		expect(openFile).not.toHaveBeenCalled();
	});

	it("checks one file, or lists what is known", async () => {
		const one = await shell(["problems", "src/اردو app.js"]);
		const path = `${project}/src/اردو app.js`;
		expect(one.out).toBe(`No errors or warnings in ${path}.`);
		expect(checkFile).toHaveBeenCalledWith(`file://${path}`, path);
		expect((await shell(["problems", "nope.js"])).err).toContain(
			"nope.js does not exist",
		);
		expect((await shell(["problems"])).out).toBe(
			"No problems in the open files or the preview.",
		);
		expect(checkFile).toHaveBeenCalledTimes(1);
	});

	it("runs a command in a new terminal tab of the same folder", async () => {
		const { code } = await shell(["run", "npm run dev"]);
		expect(code).toBe(0);
		expect(runInTerminal).toHaveBeenCalledWith("npm run dev", {
			name: "npm",
			cwd: project,
		});
		expect(confirm).not.toHaveBeenCalled();
	});

	it("hands an app to Android's installer, and nothing else", async () => {
		const install = vi.fn((_file, done) => done());
		vi.stubGlobal("system", { ...globalThis.system, installApk: install });
		writeFileSync(join(project, "my app.apk"), "apk");
		const { code, out } = await shell(["install", "my app.apk"]);
		expect(out).toContain("Android asks now whether to install my app.apk");
		expect(code).toBe(0);
		expect(install.mock.calls[0][0]).toBe(`file://${project}/my app.apk`);
		const other = await shell(["install", "src/اردو app.js"]);
		expect(other.code).toBe(1);
		expect(install).toHaveBeenCalledTimes(1);
	});

	it("asks before a dangerous command and passes the no on", async () => {
		confirm.mockResolvedValue({ confirmed: false, checked: false });
		const { code, err } = await shell(["run", "rm -rf /sdcard/*"]);
		expect(code).toBe(1);
		expect(err).toContain("did not allow");
		expect(runInTerminal).not.toHaveBeenCalled();
	});

	it("tells what is open, but no password of a server", async () => {
		roots.push({ url: "ftp://sam:secret@nas/www" });
		editorManager.files = [
			{ type: "editor", uri: "ftp://sam:secret@nas/www/a.js" },
		];
		const { out } = await shell(["status"]);
		editorManager.files = [];
		expect(out).toContain("- ftp://sam@nas/www/a.js");
		expect(out).not.toContain("secret");
	});

	it("still opens through the terminal when Kite's server is not there", async () => {
		const { code, out } = await shell(["."], {
			connection: join(dir, "none"),
			env: { KITE_BACKGROUND: "1" },
		});
		expect(code).toBe(0);
		expect(out).toContain(`]7777;open;folder;${project}`);
		const status = await shell(["status"], { connection: join(dir, "none") });
		expect(status.code).toBe(2);
		expect(status.err).toContain("Open the Kite app");
	});
});

describe("tools for coding agents", () => {
	const messages = (...list) =>
		`${list.map((one) => JSON.stringify(one)).join("\n")}\n`;

	it("speaks the Model Context Protocol through `kite mcp`", async () => {
		const { out } = await shell(["mcp"], {
			input: messages(
				{
					jsonrpc: "2.0",
					id: 0,
					method: "initialize",
					params: { protocolVersion: "2025-06-18", capabilities: {} },
				},
				{ jsonrpc: "2.0", method: "notifications/initialized" },
				{ jsonrpc: "2.0", id: 1, method: "tools/list" },
				{
					method: "tools/call",
					params: { name: "open_folder", arguments: { path: project } },
					jsonrpc: "2.0",
					id: "two",
				},
			),
		});
		const [hello, list, opened] = out
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(out.split("\n")).toHaveLength(3);
		expect(hello.result.protocolVersion).toBe("2025-06-18");
		expect(hello.result.instructions).toContain("open_folder");
		expect(list.result.tools.map((tool) => tool.name)).toEqual([
			"open_file",
			"open_folder",
			"get_editor_state",
			"get_problems",
			"run_in_terminal",
			"start_server",
			"stop_server",
			"list_servers",
			"preview_page",
			"list_connectors",
			"use_connector",
			"list_skills",
			"use_skill",
		]);
		const asks = list.result.tools.filter(
			(tool) => tool.annotations.destructiveHint,
		);
		expect(asks.map((tool) => tool.name)).toEqual([
			"run_in_terminal",
			"start_server",
			"stop_server",
			"use_connector",
		]);
		expect(opened.id).toBe("two");
		expect(opened.result.isError).toBe(false);
		expect(roots).toHaveLength(1);
	});

	const use = async (name, args) => {
		const { out } = await shell(["mcp"], {
			input: messages({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: { name, arguments: args },
			}),
		});
		return JSON.parse(out).result;
	};

	it("knows what the user means by here", async () => {
		await shell(["."]);
		const state = await use("get_editor_state", {});
		expect(state.content[0].text).toContain(
			`Current project ("here"): file://${project}\n`,
		);
	});

	it("shows a page or game without a server, with a picture for the agent", async () => {
		await shell(["."]);
		mkdirSync(join(project, "my game"), { recursive: true });
		writeFileSync(join(project, "my game/index.html"), "<h1>Snake</h1>");
		const start = vi.spyOn(servers, "start").mockResolvedValue({
			server: { status: "ready", url: "http://127.0.0.1:5500/", log: [] },
		});
		vi.spyOn(servers, "freePort").mockResolvedValue(5500);
		const { content, isError } = await use("preview_page", {
			url: join(project, "my game"),
			show: true,
		});
		expect(isError).toBe(false);
		// The open project is served, so the page finds its other files.
		expect(start.mock.calls[0][0]).toMatchObject({
			projectUrl: `file://${project}`,
			kind: "static",
		});
		expect(content[0].text).toContain(
			"http://127.0.0.1:5500/my%20game/index.html",
		);
		expect(content[1]).toEqual({
			type: "image",
			mimeType: "image/jpeg",
			data: "/9j/4A==",
		});
		const typed = await shell(["preview", "my game/index.html"]);
		expect(typed.out).toContain("Title: Snake");
		const wrong = await shell(["preview", "src/اردو app.js"]);
		expect(wrong.err).toContain("is not a page");
	});

	it("lets agents work in the services the user connected, after one question", async () => {
		const none = await use("list_connectors", {});
		expect(none.content[0].text).toContain("Settings › AI Agent › Connectors");

		await secrets.set(
			SECRETS.outsideServers,
			JSON.stringify({
				Supabase: {
					url: "https://mcp.supabase.com/mcp",
					headers: { Authorization: "Bearer sbp_hidden" },
				},
			}),
		);
		const run = vi.fn(async () => "Created the table orders");
		outsideTools.mockResolvedValue([
			{
				name: "mcp_Supabase_execute_sql",
				description: "[Supabase] Run SQL in a project",
				parameters: { type: "object", properties: { query: {} } },
				run,
			},
		]);
		const hello = await use("get_editor_state", {});
		expect(hello.content[0].text).toContain("(list_connectors): Supabase");
		const list = await use("list_connectors", { service: "supabase" });
		expect(list.content[0].text).toContain("mcp_Supabase_execute_sql");
		expect(list.content[0].text).toContain('"query"');
		expect(JSON.stringify(list)).not.toContain("sbp_hidden");

		const call = {
			tool: "mcp_Supabase_execute_sql",
			arguments: { query: "create table orders (id int)" },
		};
		confirm.mockResolvedValueOnce(false);
		expect((await use("use_connector", call)).isError).toBe(true);
		expect(run).not.toHaveBeenCalled();
		confirm.mockResolvedValueOnce(true);
		for (let i = 0; i < 2; i++) {
			const { content, isError } = await use("use_connector", call);
			expect(isError).toBe(false);
			expect(content[0].text).toBe("Created the table orders");
		}
		expect(confirm).toHaveBeenCalledTimes(2);
		expect(run.mock.calls[0][0]).toEqual(call.arguments);
		expect(settings.value.ai.terminalServices).toEqual(["inside:Supabase"]);
		await secrets.set(SECRETS.outsideServers, null);
	});

	it("gives agents the skills of Kite and the user", async () => {
		own.save(
			"---\nname: my-shop\ndescription: How I build shops\n---\nUse blue.",
		);
		const list = await use("list_skills", {});
		expect(list.content[0].text).toContain("- my-shop: How I build shops");
		const skill = await use("use_skill", { name: "my-shop" });
		expect(skill.content[0].text).toContain("Use blue.");
		expect((await use("use_skill", { name: "nope" })).isError).toBe(true);
	});

	it("answers instead of hanging when Kite is closed", async () => {
		const { out } = await shell(["mcp"], {
			connection: join(dir, "none"),
			input: messages(
				{
					method: "initialize",
					params: { clientInfo: { id: 9 } },
					jsonrpc: "2.0",
					id: 4,
				},
				{ jsonrpc: "2.0", id: "b", method: "ping" },
			),
		});
		const answers = out.split("\n").map((line) => JSON.parse(line));
		expect(answers.map(({ id }) => id)).toEqual([4, "b"]);
		expect(answers[0].error.message).toContain("open the Kite app");
	});

	it("adds itself to each installed agent once and keeps their settings", async () => {
		const home = join(dir, "home");
		const bin = join(home, "bin");
		mkdirSync(bin, { recursive: true });
		mkdirSync(join(home, ".codex"));
		for (const name of ["claude", "codex", "opencode"]) {
			writeFileSync(join(bin, name), "", { mode: 0o755 });
		}
		writeFileSync(
			join(home, ".claude.json"),
			'{"theme":"dark","mcpServers":{"x":{}}}',
			{
				mode: 0o600,
			},
		);
		writeFileSync(join(home, ".codex/config.toml"), 'model = "m"');
		const env = { PATH: `${bin}:${process.env.PATH}` };
		const first = await shell(["connect"], { home, env });
		expect(first.out.match(/can use Kite's tools now/g)).toHaveLength(3);
		const claude = JSON.parse(readFileSync(join(home, ".claude.json"), "utf8"));
		expect(claude.theme).toBe("dark");
		expect(Object.keys(claude.mcpServers)).toEqual(["x", "kite"]);
		expect(statSync(join(home, ".claude.json")).mode & 0o777).toBe(0o600);
		expect(readFileSync(join(home, ".codex/config.toml"), "utf8")).toMatch(
			/^model = "m"\n\n\[mcp_servers\.kite\]\ncommand = "kite"/,
		);
		expect(existsSync(join(home, ".gemini"))).toBe(false);
		expect(readFileSync(join(home, ".claude/CLAUDE.md"), "utf8")).toContain(
			'"Here"',
		);
		const again = await shell(["connect"], { home, env });
		expect(again.out.match(/connected already/g)).toHaveLength(3);
		const rules = readFileSync(join(home, ".codex/AGENTS.md"), "utf8");
		expect(rules.match(/<!-- kite -->/g)).toHaveLength(1);
	});

	it("adds itself to a YAML file and leaves the other lines as they are", async () => {
		const home = join(dir, "yaml");
		const bin = join(home, "bin");
		mkdirSync(bin, { recursive: true });
		mkdirSync(join(home, ".hermes"));
		mkdirSync(join(home, ".config/goose"), { recursive: true });
		for (const name of ["hermes", "goose"]) {
			writeFileSync(join(bin, name), "", { mode: 0o755 });
		}
		writeFileSync(
			join(home, ".hermes/config.yaml"),
			"model: m # mine\nmcp_servers:\n    time:\n        command: uvx\nlast: 1\n",
		);
		writeFileSync(join(home, ".config/goose/config.yaml"), "extensions: {}\n");
		const env = { PATH: `${bin}:${process.env.PATH}` };
		const only = await shell(["connect", "hermes"], { home, env });
		expect(only.out).toBe("Hermes: can use Kite's tools now");
		await shell(["connect"], { home, env });
		const text = readFileSync(join(home, ".hermes/config.yaml"), "utf8");
		expect(text).toMatch(
			/^model: m # mine\nmcp_servers:\n {4}kite:\n {6}command: kite\n/,
		);
		expect(text).toMatch(/\n {4}time:\n {8}command: uvx\nlast: 1\n$/);
		expect(text.match(/kite:/g)).toHaveLength(1);
		expect(
			readFileSync(join(home, ".config/goose/config.yaml"), "utf8"),
		).toMatch(/^extensions:\n {2}kite:\n {4}name: kite\n/);
	});
});

describe("who may connect", () => {
	const post = (headers, path = "/mcp") =>
		handle({
			path,
			method: "POST",
			headers: { host: "127.0.0.1:8436", ...headers },
			body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
		});
	const auth = (value) => ({ authorization: `Bearer ${value}` });

	it("refuses requests without the key, and every web page", async () => {
		expect((await post({})).status).toBe(401);
		expect((await post(auth("0".repeat(64)))).status).toBe(401);
		expect((await post(auth(key()))).status).toBe(200);
		expect(
			(await post({ ...auth(key()), origin: "https://evil.example" })).status,
		).toBe(403);
		expect(
			(await post({ ...auth(key()), host: "evil.example:8436" })).status,
		).toBe(403);
	});

	it("lets another app in only after the user allowed it, and asks for commands", async () => {
		const command = await bridge.connectOutside();
		const outside = secrets.get(SECRETS.outsideKey);
		expect(command).toContain(outside);
		expect(outside).not.toBe(key());
		expect((await post(auth(outside))).status).toBe(200);

		confirm.mockResolvedValue({ confirmed: false, checked: false });
		const run = await handle({
			path: "/mcp",
			method: "POST",
			headers: { host: "localhost", ...auth(outside) },
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: {
					name: "run_in_terminal",
					arguments: { command: "ls", folder: project },
				},
			}),
		});
		expect(JSON.parse(run.body).result.isError).toBe(true);
		expect(runInTerminal).not.toHaveBeenCalled();

		await bridge.disconnectOutside();
		expect((await post(auth(outside))).status).toBe(401);
	});

	it("sets Termux up with one command", async () => {
		const command = await bridge.connectOutside();
		const home = join(dir, "termux");
		mkdirSync(join(home, "usr/bin"), { recursive: true });
		const { code, out } = await new Promise((settle) => {
			const child = spawn("bash", ["-c", command], {
				cwd: home,
				env: {
					PATH: process.env.PATH,
					HOME: home,
					PREFIX: join(home, "usr"),
					NO_PROXY: "127.0.0.1",
				},
			});
			let text = "";
			child.stdout.on("data", (data) => (text += data));
			child.on("close", (status) => settle({ code: status, out: text }));
		});
		expect(code).toBe(0);
		expect(out).toContain("Connected to Kite");
		expect(statSync(join(home, ".kite/connection")).mode & 0o777).toBe(0o600);
		const opened = await new Promise((settle) => {
			const child = spawn(join(home, "usr/bin/kite"), [project], {
				env: { PATH: process.env.PATH, HOME: home },
			});
			child.on("close", settle);
		});
		expect(opened).toBe(0);
		expect(roots[0].url).toBe(`file://${project}`);
		await bridge.disconnectOutside();
	});
});
