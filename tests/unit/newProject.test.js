import prompt from "dialogs/prompt";
import newProject from "pages/fileBrowser/newProject";
import { beforeEach, expect, it, vi } from "vitest";
import fakeDisk from "../helpers/fakeDisk";

const phone = vi.hoisted(() => ({ disk: null, loaders: 0 }));

vi.mock("fileSystem", () => ({ default: (url) => phone.disk.fs(url) }));
vi.mock("dialogs/select", () => ({ default: vi.fn(async () => "html") }));
vi.mock("dialogs/prompt", () => ({
	default: vi.fn(async (title, proposed) => proposed),
}));
vi.mock("dialogs/loader", () => ({
	default: {
		create: () => {
			phone.loaders++;
			return { destroy: () => phone.loaders-- };
		},
	},
}));
vi.mock("lib/config", () => ({ default: {} }));
vi.mock("lib/projects", () => ({
	default: {
		list: () => [{ name: "html", icon: "html" }],
		get: () => ({
			files: async () => ({
				"index.html": "<title><%name%></title>",
				"css/index.css": "",
			}),
		}),
	},
}));
vi.mock("utils/helpers", () => ({
	default: {
		fixFilename: (name) => name?.trim(),
		createFileStructure: async (folder, path) => {
			const parts = path.split("/");
			const file = parts.pop();
			let at = folder;
			for (const part of parts)
				at = await phone.disk.fs(at).createDirectory(part);
			await phone.disk.fs(at).createFile(file, "");
		},
	},
}));

const HOME = "file:///home";

let entries;

beforeEach(() => {
	vi.clearAllMocks();
	phone.disk = fakeDisk();
	phone.loaders = 0;
	({ entries } = phone.disk);
	entries.set(HOME, null);
	globalThis.strings = { "new project": "New", loading: "Loading" };
});

it("makes the files, with the name of the project in them", async () => {
	prompt.mockResolvedValueOnce("$& shop");
	expect(await newProject(HOME)).toBe(`${HOME}/$& shop`);
	expect(entries.get(`${HOME}/$& shop/index.html`)).toBe(
		"<title>$& shop</title>",
	);
	expect(entries.has(`${HOME}/$& shop/css/index.css`)).toBe(true);
	expect(phone.loaders).toBe(0);
});

it("proposes a free name for the next one", async () => {
	await newProject(HOME);
	expect(await newProject(HOME)).toBe(`${HOME}/html 2`);
});

it("never touches a project of the same name, and lets the app go on", async () => {
	entries.set(`${HOME}/shop`, null);
	entries.set(`${HOME}/shop/index.html`, "mine");
	prompt.mockResolvedValueOnce("shop");
	await expect(newProject(HOME)).rejects.toThrow("already exists");
	expect(entries.get(`${HOME}/shop/index.html`)).toBe("mine");
	expect(phone.loaders).toBe(0);
});

it("leaves nothing behind when it fails, not even the waiting dialog", async () => {
	phone.disk.full = true;
	await expect(newProject(HOME)).rejects.toThrow("No space left");
	expect([...entries.keys()]).toEqual([HOME]);
	expect(phone.loaders).toBe(0);
});

it("does nothing when the user stops at the name", async () => {
	prompt.mockResolvedValueOnce(null);
	expect(await newProject(HOME)).toBeNull();
	expect(entries.size).toBe(1);
});
