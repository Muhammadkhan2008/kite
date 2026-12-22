// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
const { state } = vi.hoisted(() => ({
	state: { list: [], listeners: new Set(), prompts: [], started: [] },
}));
vi.mock("runPanel/servers", () => ({
	default: {
		list: () => state.list,
		onChange: (listener) => {
			state.listeners.add(listener);
			return () => state.listeners.delete(listener);
		},
		start: async (options) => {
			state.started.push(options);
			return { server: { id: "new" } };
		},
		stop: vi.fn(async () => true),
	},
}));
vi.mock("runPanel/tasks", () => ({ default: async () => [] }));
vi.mock("agent/workspace", () => ({
	askWorkspace: async () => ({
		url: "file:///shop",
		name: "shop",
		terminalPath: "/shop",
	}),
}));
vi.mock("components/page", () => ({
	default: () => {
		const page = document.createElement("div");
		Object.defineProperty(page, "body", { set: ($it) => page.append($it) });
		return page;
	},
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn() }));
vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("dialogs/prompt", () => ({
	default: async (...args) => {
		state.asked = args;
		return state.prompts.shift();
	},
}));
vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("native/browser", () => ({ default: { open: vi.fn() } }));
vi.mock("utils/helpers", () => ({ default: { errorMessage: String } }));

const { default: runPanel } = await import("pages/runPanel");
const { default: servers } = await import("runPanel/servers");
const $ = (selector) => document.querySelector(selector);
const button = (label) =>
	[...document.querySelectorAll("button")].find(
		(it) => it.textContent.trim() === label,
	);
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function changed() {
	for (const listener of state.listeners) listener();
	await frame();
	await frame();
}

describe("the Run page", () => {
	let server;
	beforeEach(() => {
		document.body.innerHTML = "";
		globalThis.app = document.body;
		server = {
			id: `s${Math.random()}`,
			kind: "server",
			command: "npm run dev",
			project: "shop",
			cwd: "/shop",
			url: "http://127.0.0.1:3000",
			startedAt: 1,
			status: "ready",
			log: ["$ npm run dev"],
		};
		Object.assign(state, { list: [server], prompts: [], started: [] });
		state.listeners.clear();
		runPanel();
	});

	/** happy-dom has no layout: the output is 100 px high, a line 10 px. */
	function openOutput() {
		button("Output").click();
		const $log = $(".rp-log");
		const height = () => $log.textContent.split("\n").length * 10;
		Object.defineProperty($log, "scrollHeight", { get: height });
		Object.defineProperty($log, "clientHeight", { value: 100 });
		return $log;
	}

	it("keeps the card and shows the newest line while a server prints", async () => {
		const $log = openOutput();
		const $stop = button("Stop");
		for (let i = 0; i < 40; i++) server.log.push(`request ${i}`);
		await changed();
		expect($(".rp-log")).toBe($log);
		expect(button("Stop")).toBe($stop);
		expect($log.textContent).toMatch(/request 39$/);
		expect($log.scrollTop).toBe($log.scrollHeight);
	});

	it("stays where the user is reading", async () => {
		const $log = openOutput();
		for (let i = 0; i < 40; i++) server.log.push(`request ${i}`);
		await changed();
		$log.scrollTop = 30;
		server.log.push("one more");
		await changed();
		expect($log.scrollTop).toBe(30);
		expect($log.textContent).toMatch(/one more$/);
	});

	it("shows a new state, new servers and removed ones", async () => {
		server.status = "exited";
		server.exitCode = 1;
		state.list = [
			{ ...server, id: "b", command: "vite", startedAt: 2 },
			server,
		];
		await changed();
		expect(
			[...document.querySelectorAll(".rp-card strong")].map((it) =>
				it.textContent.trim(),
			),
		).toEqual(["vite", "npm run dev"]);
		expect(button("Stop")).toBeUndefined();
		expect($(".rp-status").textContent.trim()).toBe("Exited (1)");
		state.list = [];
		await changed();
		expect($(".rp-empty")).toBeTruthy();
		state.list = [server];
		await changed();
		expect($(".rp-empty")).toBe(null);
		expect(document.querySelectorAll(".rp-card")).toHaveLength(1);
	});

	it("stops the server of its own card", () => {
		button("Stop").click();
		expect(servers.stop).toHaveBeenCalledWith(server.id);
	});

	it("takes only a port that exists", async () => {
		state.prompts = ["node a.js", 3000];
		button("Custom command").click();
		await vi.waitFor(() => expect(state.started).toHaveLength(1));
		const { test } = state.asked[3];
		expect([0, 80, 65535, 65536, 70000, 1.5].filter((it) => test(it))).toEqual([
			80, 65535,
		]);
	});
});
