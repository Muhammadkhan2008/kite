// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const stored = vi.hoisted(() => new Map());
vi.mock("lib/secrets", () => ({
	SECRETS: { ftpLogins: "ftp" },
	default: {
		get: (name) => stored.get(name) ?? null,
		set: async (name, value) => {
			if (value) stored.set(name, value);
			else stored.delete(name);
		},
	},
}));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("fileSystem/internalFs", () => ({ default: {} }));
vi.mock("utils/copyEntry", () => ({ default: vi.fn() }));
vi.mock("utils/encodings", () => ({ decode: vi.fn(), encode: vi.fn() }));
vi.mock("utils/helpers", () => ({
	default: { defineDeprecatedProperty: vi.fn() },
}));
vi.mock("utils/mimeTypes", () => ({
	default: async () => ({ lookup: () => "" }),
}));

const { default: ftpLogins } = await import("lib/ftpLogins");
const { default: Ftp } = await import("fileSystem/ftp");

const QUERY = "?mode=passive&security=ftps";
const OLD = `ftp://sam%40home:p%40ss%3A%2F%22%20word@nas:2121/${QUERY}`;
const CLEAN = `ftp://sam%40home@nas:2121/${QUERY}`;
const PASSWORD = 'p@ss:/" word';

beforeEach(() => {
	stored.clear();
	localStorage.clear();
});

describe("addresses of older versions", () => {
	it("lose the password, which is kept with the other secrets", async () => {
		const files = [
			{ id: "1", uri: OLD.replace("/?", "/www/a b.html?"), isUnsaved: true },
			{ id: "2", uri: "file:///storage/emulated/0/a.html" },
			{ id: "3", uri: "sftp://sam:other@nas:22/x" },
		];
		localStorage.storageList = JSON.stringify([
			{ url: OLD, name: "NAS" },
			{ url: "ftp://eve:two@web/", name: "Web" },
			{ url: "ftp://open.example/", name: "Open" },
		]);
		localStorage.files = JSON.stringify(files);
		localStorage["kite.project"] = OLD;
		localStorage.setItem("an.extension", OLD);
		await ftpLogins.takeFromAddresses();

		expect(JSON.parse(localStorage.storageList).map((it) => it.url)).toEqual([
			CLEAN,
			"ftp://eve@web/",
			"ftp://open.example/",
		]);
		const [first, second, third] = JSON.parse(localStorage.files);
		expect(first).toEqual({
			...files[0],
			uri: CLEAN.replace("/?", "/www/a b.html?"),
		});
		expect([second, third]).toEqual(files.slice(1));
		expect(localStorage["kite.project"]).toBe(CLEAN);
		// An extension's own data is not Kite's to change.
		expect(localStorage.getItem("an.extension")).toBe(OLD);
		expect(ftpLogins.passwordOf(first.uri)).toBe(PASSWORD);
		expect(ftpLogins.passwordOf("ftp://eve@web:21/other")).toBe("two");
	});

	it("leave lists alone that do not exist yet", async () => {
		await ftpLogins.takeFromAddresses();
		expect({ ...localStorage }).toEqual({});

		localStorage.storageList = JSON.stringify([{ url: OLD }]);
		await ftpLogins.takeFromAddresses();
		expect(Object.keys(localStorage)).toEqual(["storageList"]);
	});

	it("stay as they are when the password could not be kept", async () => {
		localStorage.recentFolders = JSON.stringify([OLD]);
		const { default: secrets } = await import("lib/secrets");
		vi.spyOn(secrets, "set").mockRejectedValueOnce(new Error("full"));
		await expect(ftpLogins.takeFromAddresses()).rejects.toThrow("full");
		expect(JSON.parse(localStorage.recentFolders)).toEqual([OLD]);
	});
});

describe("a server without a password in its address", () => {
	const connect = vi.fn((...args) => args.at(-2)("id"));
	const answers =
		(value) =>
		(...args) =>
			args.at(-2)(value);
	beforeEach(() => {
		connect.mockClear();
		globalThis.ftp = {
			connect,
			isConnected: answers(false),
			listDirectory: answers([
				{ name: "a.html", url: "/a.html", isFile: true },
			]),
		};
	});

	it("is opened with the kept one, and its files do not show it", async () => {
		await ftpLogins.save(CLEAN, PASSWORD);
		const [file] = await Ftp.fromUrl(CLEAN).lsDir();
		expect(connect.mock.calls[0].slice(0, 4)).toEqual([
			"nas",
			2121,
			"sam@home",
			PASSWORD,
		]);
		expect(file.url).toBe(
			"ftp://sam%40home@nas:2121/a.html?security=ftps&mode=passive",
		);
	});

	it("still takes the one an extension puts into the address", async () => {
		await ftpLogins.save(CLEAN, PASSWORD);
		await Ftp.fromUrl("ftp://sam%40home:mine@nas:2121/").lsDir();
		expect(connect.mock.calls[0][3]).toBe("mine");
	});
});

describe("removing a server", () => {
	it("forgets its password unless another entry uses it", async () => {
		await ftpLogins.save(CLEAN, PASSWORD);
		ftpLogins.forget(CLEAN, [{ url: `${CLEAN.split("?")[0]}www` }]);
		expect(ftpLogins.passwordOf(CLEAN)).toBe(PASSWORD);
		ftpLogins.forget(CLEAN, [{ url: "ftp://sam%40home@web/" }, {}]);
		expect(ftpLogins.passwordOf(CLEAN)).toBe("");
		expect(stored.size).toBe(0);
		ftpLogins.forget("sftp://profile-1/", []);
		ftpLogins.forget(undefined, []);
	});
});
