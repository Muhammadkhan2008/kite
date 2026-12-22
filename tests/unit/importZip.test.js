import JSZip from "jszip";
import importZip from "pages/fileBrowser/importZip";
import helpers from "utils/helpers";
import { beforeEach, expect, it, vi } from "vitest";

const { disk, failing, options } = vi.hoisted(() => ({
	disk: new Map(),
	failing: { name: "" },
	options: {},
}));

vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => disk.has(url),
		readFile: async () => disk.get(url),
		createDirectory: async (name) => disk.set(`${url}/${name}`, null),
		createFile: async (name) => disk.set(`${url}/${name}`, ""),
		writeFile: async (data) => {
			if (failing.name && url.endsWith(failing.name))
				throw new Error("No space");
			disk.set(url, new TextDecoder().decode(data));
		},
		delete: async () => {
			for (const it of [...disk.keys()])
				if (it === url || it.startsWith(`${url}/`)) disk.delete(it);
		},
	}),
}));
vi.mock("dialogs/loader", () => ({
	default: {
		create: (title, message, given) => {
			Object.assign(options, given);
			return { setMessage: options.setMessage, destroy() {} };
		},
	},
}));
vi.mock("utils/helpers", () => ({
	default: { error: vi.fn(), isCancelled: (error) => error === "cancelled" },
}));

const HOME = "file:///home";

beforeEach(async () => {
	disk.clear();
	disk.set(HOME, null);
	failing.name = "";
	options.setMessage = vi.fn();
	helpers.error.mockClear();
	globalThis.toast = vi.fn();
	globalThis.strings = { success: "Success", cancelled: "cancelled" };
	const zip = new JSZip();
	zip.file("index.html", "<h1>Shop</h1>");
	zip.file("src/app.js", "let a;");
	zip.file("src/toString", "a name every object has");
	disk.set(
		"content://downloads/document/msf%3A32",
		await zip.generateAsync({ type: "uint8array" }),
	);
	globalThis.sdcard = {
		openDocumentFile: (done) =>
			done({
				uri: "content://downloads/document/msf%3A32",
				filename: "shop.zip",
			}),
	};
});

it("names the folder after the file, not after Android's number for it", async () => {
	await importZip(HOME);
	expect(disk.get(`${HOME}/shop/index.html`)).toBe("<h1>Shop</h1>");
	expect(disk.get(`${HOME}/shop/src/app.js`)).toBe("let a;");
	expect(disk.get(`${HOME}/shop/src/toString`)).toBe("a name every object has");
	expect(toast).toHaveBeenCalledWith("Success");
});

it("does not put a project's only folder inside another one", async () => {
	const zip = new JSZip();
	zip.file("shop-main/index.html", "from GitHub");
	zip.file("shop-main/src/app.js", "let b;");
	zip.file("__MACOSX/._index.html", "a Mac's notes");
	disk.set(
		"content://downloads/document/msf%3A32",
		await zip.generateAsync({ type: "uint8array" }),
	);
	await importZip(HOME);
	expect(disk.get(`${HOME}/shop/index.html`)).toBe("from GitHub");
	expect(disk.get(`${HOME}/shop/src/app.js`)).toBe("let b;");
	expect([...disk.keys()].join()).not.toMatch(/shop-main|MACOSX/);
});

it("makes a second folder next to one with the same name", async () => {
	await importZip(HOME);
	await importZip(HOME);
	expect(disk.has(`${HOME}/shop 2/index.html`)).toBe(true);
});

it("leaves no half project behind", async () => {
	failing.name = "app.js";
	await importZip(HOME);
	expect(helpers.error).toHaveBeenCalledTimes(1);
	expect(toast).not.toHaveBeenCalled();
	expect(disk.has(`${HOME}/shop`)).toBe(false);
});

it("stops and cleans up when the user cancels", async () => {
	options.setMessage = () => options.oncancel();
	await importZip(HOME);
	expect(disk.has(`${HOME}/shop`)).toBe(false);
	expect(helpers.error).not.toHaveBeenCalled();
	expect(toast).not.toHaveBeenCalled();
});

it("does nothing when no file was picked", async () => {
	sdcard.openDocumentFile = (done, fail) => fail("cancelled");
	await importZip(HOME);
	expect(helpers.error).not.toHaveBeenCalled();
});
