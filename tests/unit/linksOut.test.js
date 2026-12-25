import { beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";

const ROOT = "file:///home/shop";
const KEY = "file:///home/.ssh/id_rsa";
const { disk, links } = vi.hoisted(() => ({ disk: new Map(), links: {} }));

/** Follows the links of the table, as the phone does. */
function real(url) {
	const link = Object.keys(links).find(
		(it) => url === it || url.startsWith(`${it}/`),
	);
	return link ? links[link] + url.slice(link.length) : url;
}
vi.mock("fileSystem", () => ({
	default: (url) => ({
		readFile: async (charset) => {
			const text = disk.get(real(url));
			if (text === undefined) throw new Error("Path not found");
			return charset ? text : new TextEncoder().encode(text);
		},
		writeFile: async (text) => disk.set(real(url), text),
		createFile: async (name, text) => disk.set(real(`${url}/${name}`), text),
		delete: async () => disk.delete(real(url)),
		exists: async () =>
			[...disk.keys()].some((it) => `${it}/`.startsWith(`${real(url)}/`)),
		stat: async () => ({ isDirectory: !disk.has(real(url)) }),
		async lsDir() {
			const from = `${real(url)}/`;
			const inside = [...disk.keys(), ...Object.keys(links)]
				.filter((it) => it.startsWith(from))
				.map((it) => it.slice(from.length).split("/")[0]);
			return [...new Set(inside)].map((name) => ({
				name,
				url: `${url}/${name}`,
				isDirectory: !disk.has(real(`${url}/${name}`)),
				isLink: `${from}${name}` in links,
			}));
		},
	}),
}));
vi.mock("lib/checkFile", () => ({ default: vi.fn() }));
vi.mock("lib/checkFiles", () => ({ default: { quietly: async () => {} } }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/settings", () => ({
	default: { value: { defaultFileEncoding: "UTF-8" } },
}));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));

await phoneEncodings();
const { getTool } = await import("agent/tools");
const run = (name, args, more) =>
	getTool(name).run(args, { workspace: { url: ROOT, name: "shop" }, ...more });

beforeEach(() => {
	disk.clear();
	for (const link of Object.keys(links)) delete links[link];
	disk.set(`${ROOT}/app.js`, "const total = 1;\n");
	disk.set(`${ROOT}/src/ui.js`, "const total = 2;\n");
	disk.set(`${ROOT}/.env`, "TOKEN=total-secret\n");
	disk.set(KEY, "total of my key\n");
	links[`${ROOT}/notes.txt`] = KEY;
	links[`${ROOT}/docs`] = "file:///home/.ssh";
	links[`${ROOT}/lib`] = `${ROOT}/src`;
	links[`${ROOT}/config.txt`] = `${ROOT}/.env`;
	globalThis.editorManager = { getFile: () => null, activeFile: null };
	globalThis.system = {
		realPlace(folder, url, resolve) {
			const parts = real(url);
			const isInside = parts === folder || parts.startsWith(`${folder}/`);
			resolve(
				isInside
					? parts.slice(folder.length + 1)
					: `..${parts.slice("file:///home".length)}`,
			);
		},
	};
});

describe("a link that leads out of the project", () => {
	it.each([
		["read_file", { path: "notes.txt" }],
		["read_file", { path: "docs/id_rsa" }],
		["write_file", { path: "notes.txt", content: "x" }],
		["write_file", { path: "docs/authorized_keys", content: "x" }],
		["edit_file", { path: "notes.txt", old_text: "my", new_text: "x" }],
		["delete_path", { path: "docs/id_rsa" }],
		["list_files", { path: "docs" }],
		["search_text", { path: "docs", query: "total" }],
		["open_file", { path: "notes.txt" }],
	])("is not followed by %s %j", async (name, args) => {
		const before = [...disk];
		await expect(run(name, args)).rejects.toThrow("leads out of the project");
		expect([...disk]).toEqual(before);
	});

	it("is named in a list, without what is behind it", async () => {
		const list = await run("list_files", { depth: 3 });
		expect(list).toContain("docs (a link the file tools do not follow)");
		expect(list).toContain("notes.txt (a link the file tools do not follow)");
		expect(list).not.toContain("id_rsa");
	});

	it("is not searched", async () => {
		const found = await run("search_text", { query: "total" });
		expect(found).toContain("app.js:1");
		expect(found).not.toContain("my key");
	});
});

it.each([
	".git/config",
	".GIT/hooks/pre-commit",
	"module/.git",
	"settings/config",
])("does not write %s, where Git finds programs to start", async (path) => {
	disk.set(`${ROOT}/.git/config`, "[core]\n");
	links[`${ROOT}/settings`] = `${ROOT}/.git`;
	const before = [...disk];
	const edit = { path, old_text: "[core]", new_text: "[alias]" };
	for (const work of [
		run("write_file", { path, content: "x" }),
		run("edit_file", edit),
	]) {
		await expect(work).rejects.toThrow("belongs to Git");
	}
	expect([...disk]).toEqual(before);
	await run("write_file", { path: ".gitignore", content: "dist\n" });
	expect(disk.get(`${ROOT}/.gitignore`)).toContain("dist");
});

describe("a link inside the project", () => {
	it("works like the file or folder it leads to", async () => {
		expect(await run("read_file", { path: "lib/ui.js" })).toContain(
			"total = 2",
		);
		await run("write_file", { path: "lib/ui.js", content: "const total = 3;" });
		expect(disk.get(`${ROOT}/src/ui.js`)).toContain("total = 3");
		expect(await run("list_files", { depth: 2 })).toContain("lib/ui.js");
	});

	it("does not take a secret file to Kite Cloud under another name", async () => {
		const cloud = { privateFiles: true };
		await expect(
			run("read_file", { path: "config.txt" }, cloud),
		).rejects.toThrow();
		const found = await run("search_text", { query: "total" }, cloud);
		expect(found).toContain("app.js:1");
		expect(found).not.toContain("total-secret");
	});
});
