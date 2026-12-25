import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";

const state = vi.hoisted(() => ({ replies: [], access: true, opened: [] }));
vi.mock("ai/config", () => ({
	default: {
		value: { permissionMode: "auto" },
		modeChanges: 0,
		activeProvider: () => ({ id: "custom" }),
	},
}));
vi.mock("mcp/index", () => ({ default: async () => [] }));
vi.mock("agent/adapters", () => ({
	default: vi.fn(async () => state.replies.shift()),
}));
vi.mock("lib/allFilesAccess", () => ({
	default: async () => ({ state: state.access ? "granted" : "missing" }),
}));
vi.mock("lib/openFolder", () => ({
	addedFolder: state.opened,
	default: (url, { name }) => state.opened.push({ url, title: name }),
}));
vi.mock("lib/checkFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("lib/checkFiles", () => ({ default: { quietly: async () => {} } }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/settings", () => ({
	default: { value: { defaultFileEncoding: "UTF-8" } },
}));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("builtins/terminalRunner", () => ({ default: vi.fn() }));
/** Real files, reached as the phone reaches them. */
vi.mock("fileSystem", () => ({
	default: (url) => {
		const at = onDisk(url);
		return {
			exists: async () => fs.existsSync(at),
			stat: async () => entry(url),
			lsDir: async () =>
				fs.readdirSync(at).map((name) => entry(`${url}/${name}`)),
			readFile: async (charset) => fs.readFileSync(at, charset && "utf8"),
			writeFile: async (text) => fs.writeFileSync(at, text),
			async createDirectory(name) {
				fs.mkdirSync(path.join(at, name));
				return `${url}/${name}`;
			},
			async createFile(name, text = "") {
				if (state.full) throw new Error("No space left on device");
				fs.writeFileSync(path.join(at, name), text);
				return `${url}/${name}`;
			},
			async copyTo(target) {
				if (state.full) throw new Error("No space left on device");
				fs.cpSync(at, path.join(onDisk(target), path.basename(at)));
			},
			delete: async () => fs.rmSync(at, { recursive: true }),
		};
	},
}));
let disk;
const onDisk = (url) => path.join(disk, url.replace("file://", ""));
const entry = (url) => ({
	url,
	name: path.basename(url),
	isDirectory: fs.statSync(onDisk(url)).isDirectory(),
});

await phoneEncodings();
const { default: Agent } = await import("agent/agent");
const { default: complete } = await import("agent/adapters");
const { default: copyToKite } = await import("lib/copyToKite");

const SHOP = "file:///storage/emulated/0/shop";
const KITE = "file:///data/user/0/com.kite.editor/files/public";
const call = (name, args = {}) => ({ id: name, name, args });
const events = (more) => ({
	onText() {},
	onToolStart() {},
	onToolEnd() {},
	onApproval: async () => "allow",
	...more,
});
const results = (agent) =>
	agent.messages
		.filter(({ role }) => role === "tool")
		.flatMap((message) => message.results.map(({ content }) => content));

beforeEach(() => {
	disk = fs.mkdtempSync(path.join(os.tmpdir(), "kite-shop-"));
	fs.mkdirSync(`${onDisk(SHOP)}/src`, { recursive: true });
	fs.mkdirSync(`${onDisk(SHOP)}/node_modules/vite`, { recursive: true });
	fs.mkdirSync(onDisk(KITE), { recursive: true });
	fs.writeFileSync(`${onDisk(SHOP)}/package.json`, "{}");
	fs.writeFileSync(`${onDisk(SHOP)}/src/main.js`, "main()\n");
	fs.writeFileSync(`${onDisk(SHOP)}/node_modules/vite/index.js`, "");
	state.access = true;
	state.full = false;
	state.opened.length = 0;
	state.opened.push({ url: SHOP, title: "shop" });
	const unsaved = { uri: `${SHOP}/src/main.js`, isUnsaved: true };
	vi.stubGlobal("editorManager", {
		files: [{ ...unsaved, filename: "main.js" }, { filename: "untitled" }],
		getFile: () => undefined,
	});
	const kept = new Map();
	vi.stubGlobal("localStorage", {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => kept.set(key, value),
	});
	vi.stubGlobal("Executor", {
		BackgroundExecutor: {
			start: vi.fn(async (_script, listen) => {
				queueMicrotask(() => {
					listen("stdout", state.output);
					listen("exit", "1");
				});
				return "1";
			}),
		},
	});
	state.output = "npm error code EPERM";
	complete.mockClear();
});
afterEach(() => {
	fs.rmSync(disk, { recursive: true });
	vi.unstubAllGlobals();
});

describe("a project in the phone's storage", () => {
	it("goes on in Kite's storage after the agent copied it", async () => {
		state.replies = [
			{ text: "", toolCalls: [call("copy_project_to_kite")] },
			{
				text: "",
				toolCalls: [
					call("edit_file", {
						path: "src/main.js",
						old_text: "main()",
						new_text: "start()",
					}),
					call("run_command", { command: "npm install" }),
				],
			},
			{ text: "Done", toolCalls: [] },
		];
		const agent = new Agent();
		await agent.run("Build it", events());
		expect(results(agent)[0]).toContain("to /public/shop.");
		expect(results(agent)[0]).toContain("not saved yet: main.js");
		expect(results(agent)[2]).toContain("(in /public/shop)");
		expect(results(agent)[2]).not.toContain("[Kite:");
		const text = (url) => fs.readFileSync(onDisk(url), "utf8");
		expect(text(`${KITE}/shop/src/main.js`)).toBe("start()\n");
		expect(text(`${SHOP}/src/main.js`)).toBe("main()\n");
		expect(fs.existsSync(onDisk(`${KITE}/shop/node_modules`))).toBe(false);
		// The model plans with the folder it is in now.
		const [before, , after] = complete.mock.calls.map(([asked]) => asked);
		const names = ({ tools }) => tools.map(({ name }) => name);
		expect(before.system).toContain("In the terminal it is /storage/emulated");
		expect(before.system).toContain("shared storage");
		expect(names(before)).toContain("copy_project_to_kite");
		expect(after.system).toContain("In the terminal it is /public/shop.");
		expect(after.system).not.toContain("shared storage");
		expect(names(after)).not.toContain("copy_project_to_kite");
		// The next message belongs to the same conversation.
		state.replies = [{ text: "Yes", toolCalls: [] }];
		const onProjectChange = vi.fn();
		await agent.run("Ready?", events({ onProjectChange }));
		expect(onProjectChange).not.toHaveBeenCalled();
	});

	it("is copied next to an older copy, and never half", async () => {
		const first = await copyToKite(SHOP, "shop", KITE);
		const second = await copyToKite(SHOP, "shop", KITE);
		expect([first.name, second.name]).toEqual(["shop", "shop-2"]);
		expect(second).toMatchObject({ files: 4, left: 1 });
		state.full = true;
		await expect(copyToKite(SHOP, "shop", KITE)).rejects.toThrow("No space");
		expect(fs.readdirSync(onDisk(KITE))).toEqual(["shop", "shop-2"]);
	});

	it("asks for All files access before the first command, once", async () => {
		state.access = false;
		const commands = [
			{ text: "", toolCalls: [call("read_file", { path: "package.json" })] },
			{ text: "", toolCalls: [call("run_command", { command: "npm ci" })] },
			{ text: "", toolCalls: [call("run_command", { command: "npm test" })] },
			{ text: "Done", toolCalls: [] },
		];
		state.replies = commands.map((reply) => ({ ...reply }));
		const onStorageAccess = vi.fn(async () => "later");
		const agent = new Agent();
		await agent.run("Build it", events({ onStorageAccess }));
		expect(onStorageAccess).toHaveBeenCalledOnce();
		expect(results(agent)[1]).toMatch(/"All files access" is off for Kite/);
		expect(results(agent)[2]).toMatch(/"All files access" is off for Kite/);

		state.replies = commands.map((reply) => ({ ...reply }));
		onStorageAccess.mockImplementation(async () => {
			state.access = true;
			return "granted";
		});
		const next = new Agent();
		await next.run("Build it", events({ onStorageAccess }));
		expect(onStorageAccess).toHaveBeenCalledTimes(2);
		expect(results(next)[1]).toMatch(/no symbolic links and runs no programs/);
		expect(results(next)[0]).not.toContain("[Kite:");
	});

	it("tells the model that Kite is open source", async () => {
		state.replies = [{ text: "Yes", toolCalls: [] }];
		await new Agent().run("Is Kite open source?", events());
		expect(complete.mock.lastCall[0].system).toContain(
			"Kite itself is open source under the MIT licence: https://github.com/",
		);
	});
});
