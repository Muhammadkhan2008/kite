import recents from "lib/recents";
import helpers from "utils/helpers";
import Url from "utils/Url";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("dialogs/select", () => ({ default: vi.fn() }));
vi.mock("lib/adRewards", () => ({ default: {} }));
vi.mock("lib/config", () => ({ default: {} }));
vi.mock("lib/fileIcons", () => ({ default: {} }));
vi.mock("lib/startAd", () => ({}));

const HOME = "file:///home";

beforeEach(() => {
	globalThis.localStorage = {};
	globalThis.editorManager = {
		files: [],
		getFile: (uri) => editorManager.files.find((file) => file.uri === uri),
		onupdate: vi.fn(),
		emit: vi.fn(),
	};
});

const open = (...paths) => {
	editorManager.files = paths.map((path) => ({
		uri: `${HOME}/${path}`,
		filename: path.split("/").pop(),
	}));
};
const uris = () => editorManager.files.map(({ uri }) => uri);

describe("open files of a folder that got another name", () => {
	it("keep the folders they are in", () => {
		open("shop/src/ui/app.js", "shop/index.html");
		helpers.updateUriOfAllActiveFiles(`${HOME}/shop`, `${HOME}/store`);
		expect(uris()).toEqual([
			`${HOME}/store/src/ui/app.js`,
			`${HOME}/store/index.html`,
		]);
	});

	it("are not the ones of a folder whose name only starts the same", () => {
		open("shop/index.html", "shop-old/index.html");
		helpers.updateUriOfAllActiveFiles(`${HOME}/shop`, `${HOME}/store`);
		expect(uris()).toEqual([
			`${HOME}/store/index.html`,
			`${HOME}/shop-old/index.html`,
		]);
		helpers.updateUriOfAllActiveFiles(`${HOME}/shop`, null);
		expect(uris()[1]).toBe(`${HOME}/shop-old/index.html`);
	});

	it("never share a file with another tab", () => {
		open("notes.txt", "old/notes.txt");
		helpers.updateUriOfAllActiveFiles(
			`${HOME}/notes.txt`,
			`${HOME}/old/notes.txt`,
		);
		expect(uris()).toEqual([`${HOME}/old/notes.txt`, null]);
	});
});

describe("recent files and folders", () => {
	beforeEach(() => {
		recents.files = [`${HOME}/shop/a.js`, `${HOME}/shop-old/b.js`];
		recents.folders = [{ url: `${HOME}/shop`, opts: { name: "shop" } }];
	});

	it("follow a folder that got another name", () => {
		recents.move(`${HOME}/shop`, `${HOME}/store`);
		expect(recents.files).toEqual([
			`${HOME}/store/a.js`,
			`${HOME}/shop-old/b.js`,
		]);
		expect(recents.folders[0].url).toBe(`${HOME}/store`);
	});

	it("forget only what was deleted", () => {
		recents.removeFile(`${HOME}/shop`);
		expect(recents.files).toEqual([`${HOME}/shop-old/b.js`]);
	});
});

it.each([
	["file:///a/b.txt", "file:///a/b.txt", "file:///a/c.txt", "file:///a/c.txt"],
	["file:///a/b/c", "file:///a/", "file:///z", "file:///z/b/c"],
	["file:///ab/c", "file:///a", "file:///z", null],
	[
		"content://com.android.externalstorage.documents/tree/1A2B%3A::1A2B:shop/src/a.js",
		"content://com.android.externalstorage.documents/tree/1A2B%3A::1A2B:shop",
		"content://com.android.externalstorage.documents/tree/1A2B%3A::1A2B:store",
		"content://com.android.externalstorage.documents/tree/1A2B%3A::1A2B:store/src/a.js",
	],
	[
		"sftp://me@host:22/shop/a.js?keyFile=k",
		"sftp://me@host:22/shop?keyFile=k",
		"sftp://me@host:22/store?keyFile=k",
		"sftp://me@host:22/store/a.js?keyFile=k",
	],
])("%s after %s became %s", (url, from, to, expected) => {
	expect(Url.moved(url, from, to)).toBe(expected);
});
