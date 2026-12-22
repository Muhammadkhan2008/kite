import { beforeEach, describe, expect, it, vi } from "vitest";

const { written, settings, copyEntry } = vi.hoisted(() => ({
	written: new Map(),
	settings: { value: { retryRemoteFsAfterFail: true } },
	copyEntry: vi.fn(async () => ({ url: "sftp://copied" })),
}));

vi.mock("lib/settings", () => ({ default: settings }));
vi.mock("utils/copyEntry", () => ({ default: copyEntry }));
vi.mock("utils/helpers", () => ({
	default: { defineDeprecatedProperty: vi.fn() },
}));
vi.mock("utils/encodings", () => ({ decode: vi.fn(), encode: vi.fn() }));
vi.mock("utils/mimeTypes", () => ({
	default: async () => ({ lookup: (name) => `type of ${name}` }),
}));
vi.mock("fileSystem/internalFs", () => ({
	default: {
		writeFile: async (file, content) => written.set(file, content),
		readFile: async (file) => ({ data: written.get(file) }),
	},
}));

const { default: Sftp } = await import("fileSystem/sftp");
const { default: Ftp } = await import("fileSystem/ftp");
const { default: nativeSftp } = await import("native/sftp");

/** The app adds this to every string (utils/polyfill). */
String.prototype.hashCode ??= function () {
	return btoa(encodeURIComponent(this)).replace(/\W/g, "");
};

const ONE = "sftp://profile-one/www";
const TWO = "sftp://profile-two/www";

/** Which server the phone is connected to; 0 when to none. */
let connected;
let log;
/** What the phone does for each action. It needs a moment for everything. */
let phone;

const file = (path) => ({
	name: path.split("/").pop(),
	url: path,
	exists: true,
	isFile: true,
});

beforeEach(() => {
	written.clear();
	vi.clearAllMocks();
	connected = 0;
	log = [];
	settings.value.retryRemoteFsAfterFail = true;
	phone = {
		isConnected: () => connected,
		connectUsingProfile: (profile) => {
			connected = profile;
		},
		stat: file,
		lsDir: (path) => [file(`${path}/a.txt`)],
	};
	vi.stubGlobal("CACHE_STORAGE", "file:///cache");
	vi.stubGlobal("strings", {});
	vi.stubGlobal("sftp", nativeSftp);
	vi.stubGlobal("Bridge", { exec });
});

/** The bridge turns bytes into base64, as in native/bridge. */
function exec(done, fail, service, action, args) {
	setTimeout(() => {
		const text = args.map((value) =>
			value instanceof ArrayBuffer ? `base64 of ${value.byteLength}` : value,
		);
		if (action !== "isConnected") log.push([connected, action, ...text]);
		try {
			done(phone[action]?.(...text) ?? "OK");
		} catch (error) {
			fail(error);
		}
	}, 1);
}

describe("SFTP server", () => {
	it("never asks one server for the files of another", async () => {
		await Promise.all([
			Sftp.fromUrl(ONE).lsDir(),
			Sftp.fromUrl(TWO).lsDir(),
			Sftp.fromUrl(ONE).stat(),
			Sftp.fromUrl(TWO).writeFile("text"),
		]);
		const asked = log.filter(([, action]) => action !== "connectUsingProfile");
		expect(
			asked.map(([server, action]) => `${server} ${action}`).sort(),
		).toEqual([
			"profile-one lsDir",
			"profile-one stat",
			"profile-two lsDir",
			"profile-two putFile",
		]);
	});

	it("does not test another login while a file is on its way", async () => {
		await Promise.all([
			Sftp.fromUrl(ONE).writeFile("text"),
			Sftp("profile-two").testConnection("request"),
		]);
		expect(log.map(([, action]) => action)).toEqual([
			"connectUsingProfile",
			"putFile",
			"testProfile",
		]);
	});

	it("does not start a login test that was cancelled before its turn", async () => {
		const reading = Sftp.fromUrl(ONE).lsDir();
		const login = Sftp("profile-two");
		const test = login.testConnection("request");
		await login.cancelConnection("request");
		await expect(test).rejects.toThrow("Cancelled");
		await reading;
		expect(log.map(([, action]) => action)).not.toContain("testProfile");
	});

	it("creates a file from bytes with these bytes", async () => {
		const bytes = new TextEncoder().encode("سلام").buffer;
		const url = await Sftp.fromUrl(ONE).createFile("new.txt", bytes);
		expect(url).toBe(`${ONE}/new.txt`);
		expect(log.slice(1).map((entry) => entry.slice(1, 3))).toEqual([
			["createFile", "/www/new.txt"],
			["putFile", "/www/new.txt"],
		]);
		expect(log[1][3]).toBe("");
		expect(written.get(log[2][3])).toBe(bytes);
	});

	it("asks for every name as it is, and finds the file again by its url", async () => {
		for (const name of [
			"a+b.txt",
			"100%.txt",
			"50%25 off.txt",
			'"q" `x`.txt',
			"back\\slash.txt",
			"what?.txt",
			"#1 [id].txt",
			"اردو é.txt",
		]) {
			log.length = 0;
			const url = await Sftp.fromUrl(ONE).createFile(name, "");
			const stat = await Sftp.fromUrl(url).stat();
			const asked = log.filter(
				([, action]) => action !== "connectUsingProfile",
			);
			expect(asked.map((entry) => entry[2])).toEqual([
				`/www/${name}`,
				`/www/${name}`,
			]);
			expect(stat.url).toBe(url);
		}
	});

	it("says where a link leads, and what type each file has", async () => {
		phone.lsDir = () => [
			{ ...file("/www/now"), isLink: true, linkTarget: "/releases/5" },
			{ ...file("/www/folder"), isFile: false, isDirectory: true },
		];
		const [link, folder] = await Sftp.fromUrl(ONE).lsDir();
		expect(link.linkTarget).toBe("sftp://profile-one/releases/5");
		expect(link.type).toBe("type of now");
		expect(folder.type).toBeUndefined();
	});

	it("moves under the same name and tells the new address", async () => {
		const url = await Sftp.fromUrl(`${ONE}/100%25.txt`).moveTo(`${ONE}/new`);
		expect(url).toBe(`${ONE}/new/100%25.txt`);
		expect(log.at(-1).slice(1)).toEqual([
			"rename",
			"/www/100%.txt",
			"/www/new/100%.txt",
		]);
	});

	it("copies to any other place", async () => {
		expect(await Sftp.fromUrl(ONE).copyTo("file:///there")).toBe(
			"sftp://copied",
		);
		expect(copyEntry).toHaveBeenCalledWith(ONE, "file:///there");
	});

	it("tries again after a lost connection, but not after a refusal", async () => {
		const tries = () =>
			log.filter(([, action]) => action === "connectUsingProfile").length;
		phone.connectUsingProfile = () => {
			throw "timeout";
		};
		await expect(Sftp.fromUrl(ONE).stat()).rejects.toThrow("timeout");
		expect(tries()).toBe(4);

		log.length = 0;
		phone.connectUsingProfile = () => {
			throw { message: "Host key changed", nonRetryable: true, code: "KEY" };
		};
		await expect(Sftp.fromUrl(ONE).stat()).rejects.toMatchObject({
			message: "Host key changed",
			code: "KEY",
		});
		expect(tries()).toBe(1);
	});

	it("always answers, and goes on after a failure", async () => {
		phone.isConnected = () => {
			throw "The phone is busy";
		};
		const fs = Sftp.fromUrl(ONE);
		for (const work of [
			() => fs.readFile(),
			() => fs.createFile("a.txt", "text"),
			() => fs.createDirectory("folder"),
			() => fs.delete(),
		]) {
			await expect(work()).rejects.toThrow("The phone is busy");
		}
		phone.isConnected = () => connected;
		expect(await fs.exists()).toBe(true);
	});
});

describe("FTP server", () => {
	it("finds a file with an unusual name again by its url", async () => {
		const paths = [];
		vi.stubGlobal("ftp", {
			connect: (...args) => args.at(-2)("id"),
			isConnected: (id, done) => done(1),
			uploadFile: (id, copy, path, done) => done(paths.push(path)),
			exists: (id, path, done) => done(paths.push(path)),
		});
		const names = ["100%.txt", "50%25 off.txt", "what?.txt", "back\\slash.txt"];
		for (const name of names) {
			const folder = Ftp.fromUrl("ftp://sam:se%40cret@nas:21/www");
			await Ftp.fromUrl(await folder.createFile(name, "")).exists();
		}
		expect(paths).toEqual(
			names.flatMap((name) => [`/www/${name}`, `/www/${name}`]),
		);
	});
});
