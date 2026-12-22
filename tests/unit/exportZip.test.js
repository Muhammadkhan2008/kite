import JSZip from "jszip";
import exportZip from "pages/fileBrowser/exportZip";
import helpers from "utils/helpers";
import { beforeEach, expect, it, vi } from "vitest";
import { loadSourceModule } from "../helpers/loadSourceModule";

const { disk, phone, options } = vi.hoisted(() => ({
	disk: new Map(),
	phone: { full: false },
	options: {},
}));

vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => disk.has(url),
		stat: async () => ({ isDirectory: disk.get(url) === null }),
		readFile: async () => disk.get(url),
		lsDir: async () =>
			[...disk.keys()]
				.filter((it) => it.startsWith(`${url}/`))
				.filter((it) => !it.slice(url.length + 1).includes("/"))
				.map((it) => ({
					url: it,
					name: it.split("/").pop(),
					isDirectory: disk.get(it) === null,
				})),
		createFile: async (name, data) => {
			disk.set(`${url}/${name}`, phone.full ? data.slice(0, 9) : data);
			if (phone.full) throw new Error("No space");
		},
		delete: async () => disk.delete(url),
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
vi.mock("utils/helpers", () => ({ default: { error: vi.fn() } }));

const HOME = "file:///home";

beforeEach(() => {
	disk.clear();
	phone.full = false;
	options.setMessage = vi.fn();
	helpers.error.mockClear();
	globalThis.toast = vi.fn();
	globalThis.strings = { success: "Success", cancelled: "cancelled" };
	disk.set(HOME, null);
	disk.set(`${HOME}/shop`, null);
	disk.set(`${HOME}/shop/index.html`, "<p>Shop</p>".repeat(1000));
	disk.set(`${HOME}/shop/src`, null);
	disk.set(`${HOME}/shop/src/app.js`, "let a;");
	disk.set(`${HOME}/shop/empty`, null);
	disk.set(`${HOME}/notes.txt`, "notes");
});

it("packs a folder, smaller than it was, under its own name", async () => {
	expect(await exportZip(HOME, [`${HOME}/shop`])).toBe(true);
	const data = disk.get(`${HOME}/shop.zip`);
	expect(data.byteLength).toBeLessThan(1500);
	const zip = await JSZip.loadAsync(data);
	expect(await zip.file("shop/src/app.js").async("text")).toBe("let a;");
	expect(zip.files["shop/empty/"].dir).toBe(true);
});

it("never writes over a zip that is there", async () => {
	disk.set(`${HOME}/archive.zip`, "mine");
	await exportZip(HOME, [`${HOME}/shop`, `${HOME}/notes.txt`]);
	expect(disk.get(`${HOME}/archive.zip`)).toBe("mine");
	const zip = await JSZip.loadAsync(disk.get(`${HOME}/archive 2.zip`));
	expect(await zip.file("notes.txt").async("text")).toBe("notes");
});

it("counts up", async () => {
	await exportZip(HOME, [`${HOME}/shop`]);
	const counts = options.setMessage.mock.calls
		.map(([text]) => Number(/\((\d+)%\)/.exec(text)?.[1]))
		.filter((count) => !Number.isNaN(count));
	expect(counts.length).toBeGreaterThan(1);
	expect(counts).toEqual([...counts].sort((a, b) => a - b));
});

it("leaves no cut zip on a full phone", async () => {
	phone.full = true;
	expect(await exportZip(HOME, [`${HOME}/shop`])).toBe(false);
	expect(disk.has(`${HOME}/shop.zip`)).toBe(false);
	expect(helpers.error).toHaveBeenCalledTimes(1);
});

it("stops when the user cancels", async () => {
	options.setMessage = () => options.oncancel();
	expect(await exportZip(HOME, [`${HOME}/shop`])).toBe(false);
	expect(disk.has(`${HOME}/shop.zip`)).toBe(false);
	expect(helpers.error).not.toHaveBeenCalled();
});

it("says that a file on an SD card could not be written", async () => {
	const sdcard = {
		createFile: (parent, name, done) => done(`${parent}/${name}`),
		write: (url, data, done, fail) => fail("No space"),
	};
	const externalFs = loadSourceModule(
		"src/fileSystem/externalFs.js",
		{
			"dialogs/loader": {},
			"utils/encodings": {},
			"utils/helpers": {},
			"utils/Url": {},
		},
		{ sdcard },
	).default;
	const writing = externalFs.createFile("content://card", "a.zip", "text");
	const outcome = await Promise.race([
		writing.then(
			() => "written",
			() => "refused",
		),
		new Promise((done) => setTimeout(done, 300, "waits for ever")),
	]);
	expect(outcome).toBe("refused");
});
