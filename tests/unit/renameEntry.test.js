import deleteEntry from "utils/deleteEntry";
import renameEntry from "utils/renameEntry";
import { beforeEach, describe, expect, it, vi } from "vitest";
import fakeDisk from "../helpers/fakeDisk";

const phone = vi.hoisted(() => ({ disk: null }));

vi.mock("fileSystem", () => ({ default: (url) => phone.disk.fs(url) }));

const HOME = "file:///home";
const TERMUX = "content://com.termux.documents/tree/home::home";

let disk;

beforeEach(() => {
	disk = phone.disk = fakeDisk();
	disk.entries.set(HOME, null);
	disk.entries.set(`${HOME}/a.txt`, "a");
	disk.entries.set(`${HOME}/b.txt`, "b");
});

describe("renaming", () => {
	it("refuses a name that is taken", async () => {
		await expect(renameEntry(`${HOME}/a.txt`, "b.txt")).rejects.toThrow(
			'"b.txt" already exists',
		);
		expect(disk.entries.get(`${HOME}/a.txt`)).toBe("a");
		expect(disk.entries.get(`${HOME}/b.txt`)).toBe("b");
	});

	it("gives a free name", async () => {
		expect(await renameEntry(`${HOME}/a.txt`, "c.txt")).toBe(`${HOME}/c.txt`);
		expect(disk.entries.get(`${HOME}/c.txt`)).toBe("a");
	});

	it("changes capitals, also where the phone calls that the same file", async () => {
		const { fs } = disk;
		phone.disk = {
			...disk,
			fs: (url) => ({ ...fs(url), exists: async () => true }),
		};
		expect(await renameEntry(`${HOME}/a.txt`, "A.txt")).toBe(`${HOME}/A.txt`);
	});

	it("sees two files that differ in capitals", async () => {
		disk.entries.set(`${HOME}/A.txt`, "other");
		await expect(renameEntry(`${HOME}/a.txt`, "A.txt")).rejects.toThrow();
		expect(disk.entries.get(`${HOME}/A.txt`)).toBe("other");
	});

	it("still works for a file that was opened alone", async () => {
		const { fs } = disk;
		phone.disk = {
			...disk,
			fs: (url) => ({
				...fs(url),
				exists: async () => {
					throw new Error("Permission denied");
				},
			}),
		};
		expect(await renameEntry(`${HOME}/a.txt`, "c.txt")).toBe(`${HOME}/c.txt`);
	});
});

describe("deleting in a terminal's storage", () => {
	/** Such a storage deletes a folder only when it is empty. */
	beforeEach(() => {
		const { fs } = disk;
		phone.disk = {
			...disk,
			fs: (url) => ({
				...fs(url),
				delete: async () => {
					const { length } = await fs(url).lsDir();
					if (length && !url.endsWith("/link")) throw new Error("Not empty");
					disk.entries.delete(url);
				},
			}),
		};
		for (const dir of ["", "/shop", "/shop/src", "/shop/link"])
			disk.entries.set(TERMUX + dir, null);
		disk.entries.set(`${TERMUX}/shop/src/app.js`, "app");
		disk.entries.set(`${TERMUX}/shop/link/photo.jpg`, "photo");
	});

	it("empties a folder, but never what a link points to", async () => {
		await deleteEntry(`${TERMUX}/shop`, true);
		expect(disk.entries.has(`${TERMUX}/shop`)).toBe(false);
		expect(disk.entries.has(`${TERMUX}/shop/src/app.js`)).toBe(false);
		expect(disk.entries.get(`${TERMUX}/shop/link/photo.jpg`)).toBe("photo");
	});
});
