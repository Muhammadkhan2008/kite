import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import pasteEntry from "lib/pasteEntry";
import appSettings from "lib/settings";
import { beforeEach, describe, expect, it, vi } from "vitest";
import fakeDisk from "../helpers/fakeDisk";

const phone = vi.hoisted(() => ({ disk: null }));

vi.mock("fileSystem", () => ({ default: (url) => phone.disk.fs(url) }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn(async () => true) }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("utils/helpers", () => ({ default: { uuid: () => "waits" } }));

const HOME = "file:///home";
const CARD =
	"content://com.android.externalstorage.documents/tree/1A2B%3A::1A2B:";

let disk;

beforeEach(() => {
	vi.clearAllMocks();
	disk = phone.disk = fakeDisk();
	appSettings.value = {
		useFileOperationExclusions: false,
		excludeFolders: ["**/node_modules/**"],
	};
	globalThis.strings = {
		warning: "Warning",
		"file already exists force named": "'{name}' already exists. Overwrite?",
		"cannot paste folder into itself": "Not into itself",
	};
	for (const dir of ["", "/shop", "/shop/src", "/old", "/old/shop"])
		disk.entries.set(HOME + dir, null);
	disk.entries.set(`${HOME}/notes.txt`, "new notes");
	disk.entries.set(`${HOME}/old/notes.txt`, "old notes");
	disk.entries.set(`${HOME}/shop/src/app.js`, "new app");
	disk.entries.set(`${HOME}/old/shop/app.js`, "old app");
});

const file = (options) => ({ isDirectory: false, ...options });
const folder = (options) => ({ isDirectory: true, ...options });

describe("pasting next to the original", () => {
	it("makes a second file", async () => {
		const { url } = await pasteEntry(`${HOME}/notes.txt`, HOME, file());
		expect(url).toBe(`${HOME}/notes 2.txt`);
		expect(disk.entries.get(url)).toBe("new notes");
		expect(confirm).not.toHaveBeenCalled();
	});

	it("makes a second folder with all that is in it", async () => {
		const { url } = await pasteEntry(`${HOME}/shop`, HOME, folder());
		expect(url).toBe(`${HOME}/shop 2`);
		expect(disk.entries.get(`${url}/src/app.js`)).toBe("new app");
	});

	it("leaves something that was cut where it is", async () => {
		const url = `${HOME}/notes.txt`;
		expect(await pasteEntry(url, HOME, file({ cut: true }))).toEqual({ url });
		expect(disk.entries.get(url)).toBe("new notes");
	});
});

describe("pasting over something", () => {
	it.each([
		["copied", false],
		["cut", true],
	])("replaces it with a %s file", async (_, cut) => {
		const pasted = await pasteEntry(
			`${HOME}/notes.txt`,
			`${HOME}/old`,
			file({ cut }),
		);
		const url = `${HOME}/old/notes.txt`;
		expect(pasted).toEqual({ url, replaced: url });
		expect(disk.entries.get(url)).toBe("new notes");
		expect(disk.entries.has(`${HOME}/notes.txt`)).toBe(!cut);
		expect([...disk.entries.keys()].join()).not.toContain("waits");
	});

	it("replaces a folder and keeps nothing of the old one", async () => {
		await pasteEntry(`${HOME}/shop`, `${HOME}/old`, folder({ cut: true }));
		expect(disk.entries.get(`${HOME}/old/shop/src/app.js`)).toBe("new app");
		expect(disk.entries.has(`${HOME}/old/shop/app.js`)).toBe(false);
		expect(disk.entries.has(`${HOME}/shop`)).toBe(false);
	});

	it.each([
		["notes.txt", file, false],
		["notes.txt", file, true],
		["shop", folder, true],
	])("keeps both when the phone is full: %s", async (name, options, cut) => {
		const before = [...disk.entries].sort();
		disk.full = true;
		await expect(
			pasteEntry(`${HOME}/${name}`, `${HOME}/old`, options({ cut })),
		).rejects.toThrow("No space left");
		expect([...disk.entries].sort()).toEqual(before);
	});

	it("does nothing without a yes", async () => {
		confirm.mockResolvedValueOnce(false);
		const before = [...disk.entries];
		const pasted = await pasteEntry(`${HOME}/shop`, `${HOME}/old`, folder());
		expect(pasted).toEqual({ url: null });
		expect([...disk.entries]).toEqual(before);
	});

	it("never replaces a folder with a part of itself", async () => {
		disk.entries.set(`${HOME}/shop/shop`, null);
		const before = [...disk.entries];
		await pasteEntry(`${HOME}/shop/shop`, HOME, folder({ cut: true }));
		expect(alert).toHaveBeenCalled();
		expect([...disk.entries]).toEqual(before);
	});

	it("never replaces anything with what is not copied", async () => {
		appSettings.value.useFileOperationExclusions = true;
		for (const dir of ["", "/old"])
			disk.entries.set(`${HOME}${dir}/node_modules`, null);
		const pasted = await pasteEntry(
			`${HOME}/node_modules`,
			`${HOME}/old`,
			folder(),
		);
		expect(pasted).toEqual({ url: null, skipped: true });
		expect(confirm).not.toHaveBeenCalled();
	});
});

it("does not paste a folder into itself", async () => {
	await pasteEntry(`${HOME}/shop`, `${HOME}/shop/src`, folder());
	expect(alert).toHaveBeenCalledWith("Warning", "Not into itself");
	expect(disk.entries.has(`${HOME}/shop/src/shop`)).toBe(false);
});

it("keeps the original when another storage cannot take it", async () => {
	disk.entries.set(CARD, null);
	disk.full = true;
	await expect(
		pasteEntry(`${HOME}/notes.txt`, CARD, file({ cut: true })),
	).rejects.toThrow("No space left");
	expect(disk.entries.get(`${HOME}/notes.txt`)).toBe("new notes");
});
