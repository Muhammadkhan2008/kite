// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const files = vi.hoisted(() => new Map());
vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => files.has(url),
		stat: async () => {
			if (!files.has(url)) throw new Error("not found");
			return { isDirectory: files.get(url) === null };
		},
		readFile: async () => {
			if (!files.has(url)) throw new Error("not found");
			return files.get(url);
		},
		writeFile: async (data) => files.set(url, data),
		createFile: async (name, data) => files.set(`${url}/${name}`, data),
	}),
}));
vi.mock("lib/kiteOpen", () => ({ openRequestReader: () => (text) => text }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));

const { default: servedFile } = await import("preview/servedFile");
const { default: startStaticServer } = await import("runPanel/staticServer");
/** The app adds this to every string (utils/polyfill). */
String.prototype.hashCode ??= function () {
	return btoa(this).replace(/\W/g, "");
};

const ROOT = "file:///sdcard/site";
let ask;

beforeEach(async () => {
	files.clear();
	vi.stubGlobal("CACHE_STORAGE", "file:///cache");
	vi.stubGlobal("sdcard", {
		formatUri: (uri, ok, fail) =>
			/missing/.test(uri) ? fail("not found") : ok(`${uri}#real`),
	});
	let handler;
	const answers = [];
	vi.stubGlobal("CreateServer", (_port, onStart) => {
		setTimeout(onStart);
		return {
			setOnRequestHandler: (fn) => {
				handler = fn;
			},
			send: (_id, data) => answers.push(data),
			stop: (ok) => ok(),
		};
	});
	await startStaticServer(ROOT, 8080, () => {});
	ask = async (path, query) => {
		await handler({ requestId: "1", path, query });
		return answers.at(-1);
	};
});
afterEach(() => vi.unstubAllGlobals());

it("opens files with # and % in their name", async () => {
	files.set(`${ROOT}/C# notes.txt`, "a");
	files.set(`${ROOT}/100% done.html`, "<h1>All done</h1>");
	expect((await ask("/C# notes.txt")).path).toBe(
		"file:///sdcard/site/C%23%20notes.txt",
	);
	expect((await ask("/100% done.html")).body).toContain("All done");
});

it("sends a folder's page with the slash its links need", async () => {
	files.set(`${ROOT}/docs`, null);
	files.set(`${ROOT}/docs/`, null);
	files.set(`${ROOT}/docs/index.html`, "<h1>Docs</h1>");
	expect(await ask("/docs", "page=2")).toMatchObject({
		status: 302,
		headers: { Location: "/docs/?page=2" },
	});
	expect((await ask("/docs/")).body).toContain("Docs");
});

it("finds about.html for a link to about, and still answers 404", async () => {
	files.set(`${ROOT}/about.html`, "<h1>About</h1>");
	expect((await ask("/about")).body).toContain("About");
	expect((await ask("/nothing")).status).toBe(404);
	expect((await ask("/nothing.png")).status).toBe(404);
});

it("does not follow a link to the user's keys", async () => {
	files.set(`${ROOT}/notes.txt`, "my key");
	files.set(`${ROOT}/plain.txt`, "hello");
	files.set(`${ROOT}/broken.txt`, "");
	vi.stubGlobal("system", {
		realPlace(folder, url, resolve, reject) {
			if (url.endsWith("broken.txt")) reject("broken.txt is a link to nothing");
			else if (url.endsWith("notes.txt")) resolve("../.ssh/id_rsa");
			else resolve(url.slice(folder.length + 1));
		},
	});
	expect(await ask("/notes.txt")).toEqual({
		status: 403,
		body: "Outside of the project",
	});
	expect((await ask("/broken.txt")).status).toBe(404);
	expect((await ask("/plain.txt")).status).toBe(200);
});

it("streams a picked folder's file itself, without a copy in the cache", async () => {
	expect(await servedFile("content://tree/pic.png")).toBe(
		"content://tree/pic.png#real",
	);
	expect(files.size).toBe(0);
	await expect(servedFile("content://tree/missing.png")).rejects.toBeTruthy();
});

it("keeps one copy of a file from elsewhere, and goes on after a missing one", async () => {
	const url = "smb://pc/pic.png";
	await expect(servedFile("smb://pc/none.png")).rejects.toThrow("not found");
	files.set(url, "one");
	const at = await servedFile(url);
	files.set(url, "two");
	expect(await servedFile(url)).toBe(at);
	expect(files.get(at)).toBe("two");
	expect(files.size).toBe(2);
});
