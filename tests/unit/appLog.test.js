// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { disk, state } = vi.hoisted(() => ({
	disk: new Map(),
	state: { full: false, shared: "" },
}));
const later = () => new Promise((resolve) => setTimeout(resolve, 10));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => disk.has(url),
		async readFile() {
			await later();
			return disk.get(url);
		},
		async writeFile(text) {
			await later();
			if (state.full) throw new Error("No space left");
			disk.set(url, text);
		},
		async createFile(name, text) {
			await later();
			if (state.full) throw new Error("No space left");
			disk.set(`${url}/${name}`, text);
		},
	}),
}));
vi.mock("components/page", () => ({
	default: () => {
		const page = document.createElement("div");
		Object.defineProperty(page, "body", {
			set: (body) => page.replaceChildren(body),
		});
		return page;
	},
}));
vi.mock("components/toast", () => ({ default: () => {} }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));

const FILE = "file:///data/Kite.log";
globalThis.tag = tag;
globalThis.DATA_STORAGE = "file:///data";
globalThis.BuildInfo = {};
globalThis.app = document.body;
globalThis.strings = {};
const { default: logger } = await import("lib/logger");
const { default: BugReport } = await import("pages/bugReport/bugReport");

beforeEach(() => {
	disk.clear();
	state.full = false;
	window.system = { shareText: (text) => (state.shared = text) };
});
afterEach(() => vi.restoreAllMocks());

it("keeps what is logged in the same moment", async () => {
	vi.spyOn(Date, "now").mockReturnValue(1);
	logger.log("error", "Failed to load plugins!");
	logger.log("error", new TypeError("x is not a function"));
	logger.log("debug", "noise");
	await logger.flush();
	expect(disk.get(FILE)).toContain("[ERROR] Failed to load plugins!\n");
	expect(disk.get(FILE)).toContain("TypeError: x is not a function");
	expect(disk.get(FILE)).not.toContain("noise");
});

it("writes one part after the other", async () => {
	logger.log("error", "first");
	void logger.flush();
	logger.log("error", "second");
	void logger.flush();
	logger.log("info", "third");
	await logger.flush();
	const said = disk.get(FILE).match(/(?:first|second|third)/g);
	expect(said).toEqual(["first", "second", "third"]);
});

it("tries again when the phone was full", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	state.full = true;
	logger.log("error", "while full");
	await logger.flush();
	expect(disk.has(FILE)).toBe(false);
	state.full = false;
	await logger.flush();
	expect(disk.get(FILE)).toContain("while full");
});

it("stays small, with whole lines and the newest at the end", async () => {
	disk.set(FILE, "[old] a line of the log\n".repeat(400_000));
	logger.log("error", "newest");
	const start = performance.now();
	await logger.flush();
	expect(performance.now() - start).toBeLessThan(1000);
	const text = disk.get(FILE);
	expect(text.length).toBeLessThan(1024 * 1024);
	expect(text.startsWith("[old] a line")).toBe(true);
	expect(text.endsWith("[ERROR] newest")).toBe(true);
});

it("a bug report has the error of a moment ago, without passwords", async () => {
	logger.log("error", "ftp://sam:s3cret@host.example/a.txt: refused");
	logger.log("Plugin without a level");
	const page = BugReport();
	page.querySelector("textarea").value = "It does not open";
	page.querySelector("button.primary").click();
	await vi.waitFor(() => expect(state.shared).toContain("## Recent log"));
	expect(state.shared).toContain("ftp://…@host.example/a.txt: refused");
	expect(state.shared).not.toContain("s3cret");
	expect(state.shared).toContain("Plugin without a level");
});
