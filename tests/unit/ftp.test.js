import { beforeEach, describe, expect, it, vi } from "vitest";

const written = vi.hoisted(() => new Map());
const { settings, copyEntry, multiPrompt } = vi.hoisted(() => ({
	settings: { value: { retryRemoteFsAfterFail: true } },
	copyEntry: vi.fn(async () => ({ url: "ftp://copied" })),
	multiPrompt: vi.fn(),
}));

vi.mock("lib/settings", () => ({ default: settings }));
vi.mock("utils/copyEntry", () => ({ default: copyEntry }));
vi.mock("utils/helpers", () => ({
	default: {
		defineDeprecatedProperty: vi.fn(),
		canShowAds: () => false,
		showInterstitialIfReady: vi.fn(),
		error: vi.fn(),
	},
}));
vi.mock("utils/encodings", () => ({ decode: vi.fn(), encode: vi.fn() }));
vi.mock("utils/mimeTypes", () => ({
	default: async () => ({ lookup: (name) => `type of ${name}` }),
}));
vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("fileSystem/sftp", () => ({ default: vi.fn() }));
vi.mock("fileSystem/internalFs", () => ({
	default: {
		writeFile: async (file, content) => written.set(file, content),
		readFile: async (file) => ({ data: `read ${file}` }),
	},
}));
vi.mock("lib/startAd", () => ({ interstitialAd: null }));
vi.mock("dialogs/loader", () => ({
	default: { create: vi.fn(), destroy: vi.fn() },
}));
vi.mock("dialogs/multiPrompt", () => ({ default: multiPrompt }));

const { default: Ftp } = await import("fileSystem/ftp");
const { default: remoteStorage } = await import("lib/remoteStorage");
const { default: helpers } = await import("utils/helpers");

/** The app adds this to every string (utils/polyfill). */
String.prototype.hashCode ??= function () {
	return btoa(this).replace(/\W/g, "");
};

const URL = "ftp://sam:secret@nas:21/www?security=ftps&mode=active";
const AT = "ftp://sam:secret@nas:21/www/new.txt?security=ftps&mode=active";

let isConnected;
/** What the phone does for each action; the last two arguments are callbacks. */
const phone = (action, answer) => {
	ftp[action] = vi.fn((...args) => {
		const [done, fail] = args.slice(-2);
		try {
			done(answer(...args.slice(0, -2)));
		} catch (error) {
			fail(error.message ? { ...error, message: error.message } : error);
		}
	});
};
const refuse = (error) => () => {
	throw error;
};

beforeEach(() => {
	written.clear();
	vi.clearAllMocks();
	isConnected = 0;
	vi.stubGlobal("CACHE_STORAGE", "file:///cache");
	vi.stubGlobal("strings", {});
	vi.stubGlobal("ftp", {});
	settings.value.retryRemoteFsAfterFail = true;
	phone("isConnected", () => isConnected);
	phone("connect", () => {
		isConnected = 1;
		return "id";
	});
	phone("getStat", () => ({ name: "www", isDirectory: true }));
	phone("getWorkingDirectory", () => "/home");
	phone("uploadFile", () => "OK");
});

describe("FTP server", () => {
	it("tells the phone the chosen encryption and connection mode", async () => {
		await Ftp.fromUrl(URL).stat();
		expect(ftp.connect.mock.calls[0].slice(0, 5)).toEqual([
			"nas",
			21,
			"sam",
			"secret",
			{ securityType: "ftps", connectionMode: "active" },
		]);
	});

	it("tells them in the order Android and iOS read them", async () => {
		const { default: api } = await vi.importActual("native/ftp");
		const exec = vi.fn();
		vi.stubGlobal("Bridge", { exec });
		const options = { securityType: "ftps", connectionMode: "active" };
		api.connect("nas", 21, "sam", "secret", options, vi.fn(), vi.fn());
		expect(exec.mock.calls[0].slice(2)).toEqual([
			"Ftp",
			"connect",
			["nas", 21, "sam", "secret", "active", "ftps"],
		]);
	});

	it("tries again after a lost connection, but not after a refusal", async () => {
		phone("connect", refuse("timeout"));
		await expect(Ftp.fromUrl(URL).stat()).rejects.toThrow("timeout");
		expect(ftp.connect).toHaveBeenCalledTimes(4);

		phone(
			"connect",
			refuse({ message: "530 Login incorrect.", nonRetryable: true }),
		);
		await expect(Ftp.fromUrl(URL).stat()).rejects.toThrow("530");
		expect(ftp.connect).toHaveBeenCalledOnce();
	});

	it("does not mix the text of files made at the same time", async () => {
		const uploads = {};
		phone("uploadFile", (id, copy, path) => {
			uploads[path] = written.get(copy);
		});
		const folder = Ftp.fromUrl(URL);
		await folder.stat();
		await Promise.all([
			folder.createFile("a.txt", "one"),
			folder.createFile("b.txt", "two"),
		]);
		expect(uploads).toEqual({ "/www/a.txt": "one", "/www/b.txt": "two" });
	});

	it("gives a new file its address, and says why there is none", async () => {
		const folder = Ftp.fromUrl(URL);
		expect(await folder.createFile("new.txt", "x")).toBe(AT);
		phone("uploadFile", refuse({ message: "The server refused: 553 No." }));
		await expect(folder.createFile("new.txt", "x")).rejects.toThrow(
			"The server refused: 553 No.",
		);
	});

	it("copies to another place", async () => {
		expect(await Ftp.fromUrl(URL).copyTo("file:///there")).toBe("ftp://copied");
		expect(copyEntry).toHaveBeenCalledWith(URL, "file:///there");
	});
});

describe("adding an FTP server", () => {
	const form = { username: "", password: "", hostname: "nas", alias: "NAS" };

	it("uses port 21 when the field is empty", async () => {
		multiPrompt.mockResolvedValueOnce({ ...form, port: "", ftps: true });
		const storage = await remoteStorage.addFtp();
		expect(storage.url).toBe("ftp://nas:21/?mode=passive&security=ftps");
		expect(storage.home).toBe("/home");
		expect(ftp.connect.mock.calls[0].slice(1, 3)).toEqual([21, "anonymous"]);
	});

	it("does nothing when the form is closed", async () => {
		multiPrompt.mockRejectedValueOnce(undefined);
		expect(await remoteStorage.addFtp()).toBeNull();
		expect(helpers.error).not.toHaveBeenCalled();
	});

	it("shows what is wrong and opens the form again with everything in it", async () => {
		phone("connect", refuse({ message: "530", nonRetryable: true }));
		multiPrompt
			.mockResolvedValueOnce({ ...form, username: "sam", port: "2121" })
			.mockRejectedValueOnce(undefined);
		expect(await remoteStorage.addFtp()).toBeNull();
		expect(helpers.error.mock.calls[0][0].message).toBe("530");
		const fields = multiPrompt.mock.calls[1][1].flat();
		const value = (id) => fields.find((field) => field.id === id).value;
		expect([value("alias"), value("username"), value("port")]).toEqual([
			"NAS",
			"sam",
			2121,
		]);
	});
});
