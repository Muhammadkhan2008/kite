import JSZip from "jszip";
import { beforeEach, expect, it, vi } from "vitest";
import formatDownloadProgress from "../../src/lib/downloadProgress.js";
import { loadSourceModule } from "../helpers/loadSourceModule";

const PLUGINS = "file:///plugins";
const DIR = `${PLUGINS}/stats`;
const ZIP = "file:///stats.zip";
let disk;
let states;
let full;
let load;
let oncancel;
let onconfirm;

beforeEach(() => {
	disk = new Map([[PLUGINS, null]]);
	states = new Map();
	full = "";
	load = vi.fn(async () => true);
	onconfirm = vi.fn(async () => true);
});

it("installs every file, also in folders", async () => {
	await ship({ "main.js": "v1", "src/deep/a.js": "a", "empty/": null });
	await install();
	expect(text("main.js")).toBe("v1");
	expect(text("src/deep/a.js")).toBe("a");
	expect(disk.has(`${DIR}/empty`)).toBe(true);
	expect(JSON.parse(text("plugin.json")).source).toBe(ZIP);
	expect(load.mock.calls).toEqual([["stats", true]]);
});

it("removes files the new version does not have", async () => {
	await installed({ "main.js": "v1", "old.js": "old" });
	await ship({ "main.js": "v2" });
	await install();
	expect(text("main.js")).toBe("v2");
	expect(disk.has(`${DIR}/old.js`)).toBe(false);
});

it("keeps and starts the old version when the new one does not start", async () => {
	await installed({ "main.js": "v1", "old.js": "old" });
	await ship({ "main.js": "v2", "new.js": "new" });
	load.mockRejectedValueOnce(new Error("init failed"));
	await expect(install()).rejects.toThrow("init failed");
	expect(text("main.js")).toBe("v1");
	expect(text("old.js")).toBe("old");
	expect(disk.has(`${DIR}/new.js`)).toBe(false);
	expect(load.mock.calls).toEqual([["stats", true], ["stats"]]);
});

it("does not call an incomplete extension installed", async () => {
	await ship({ "main.js": "v1", "src/part.js": "part" });
	full = "part.js";
	await expect(install()).rejects.toThrow("No space");
	expect(disk.has(DIR)).toBe(false);
	expect(load).not.toHaveBeenCalled();
});

it("keeps the old version when the phone is full", async () => {
	await installed({ "main.js": "v1", "src/part.js": "part 1" });
	await ship({ "main.js": "v2", "src/part.js": "part 2" });
	full = "part.js";
	await expect(install()).rejects.toThrow("No space");
	expect(text("main.js")).toBe("v1");
	expect(text("src/part.js")).toBe("part 1");
	expect(load).not.toHaveBeenCalled();
});

it("repairs a file that is damaged or missing on the disk", async () => {
	await installed({ "main.js": "v1", "a.js": "a" });
	disk.set(`${DIR}/main.js`, bytes(""));
	disk.delete(`${DIR}/a.js`);
	await install();
	expect(text("main.js")).toBe("v1");
	expect(text("a.js")).toBe("a");
});

it("says that a download is empty or no zip", async () => {
	for (const data of [bytes(""), bytes("<html>Not found</html>")]) {
		disk.set(ZIP, data);
		await expect(install()).rejects.toThrow("This is not a zip file");
	}
	expect(disk.has(DIR)).toBe(false);
});

it("stops when the user taps Cancel, also while it still downloads", async () => {
	await ship({ "main.js": "v1" });
	const running = install({ hangs: true });
	await vi.waitFor(() => expect(oncancel).toBeTypeOf("function"));
	oncancel();
	await expect(running).rejects.toThrow("cancelled");
	expect(disk.has(DIR)).toBe(false);
});

it("asks about dependencies only when one is missing", async () => {
	await installed({ "main.js": "v1" });
	const manifest = { id: "more", main: "main.js", dependencies: ["stats"] };
	await ship({ "main.js": "more" }, manifest);
	await install();
	expect(onconfirm).not.toHaveBeenCalled();
	expect(load).toHaveBeenLastCalledWith("more", true);
});

it("is not installed when the user refuses a dependency", async () => {
	const manifest = { id: "more", main: "main.js", dependencies: ["stats"] };
	await ship({ "main.js": "more" }, manifest);
	onconfirm.mockResolvedValue(false);
	await expect(install()).rejects.toThrow("cancelled");
	expect(disk.has(`${PLUGINS}/more`)).toBe(false);
});

/** Puts a zip with these files where the store has it. */
async function ship(files, manifest = { id: "stats", main: "main.js" }) {
	const zip = new JSZip();
	zip.file("plugin.json", JSON.stringify(manifest));
	for (const [name, content] of Object.entries(files)) {
		if (content === null) zip.folder(name);
		else zip.file(name, content);
	}
	const data = await zip.generateAsync({ type: "uint8array" });
	disk.set(ZIP, data.buffer);
}

async function installed(files) {
	await ship(files);
	await install();
	load.mockClear();
	load.loaded = new Set(["stats"]);
}

function install({ hangs = false } = {}) {
	const fsOperation = phone(hangs);
	return loadSourceModule(
		"src/lib/installPlugin.js",
		{
			fileSystem: fsOperation,
			"dialogs/alert": vi.fn(),
			"dialogs/confirm": onconfirm,
			"dialogs/loader": {
				create: (title, message, options) => {
					oncancel = options.oncancel;
					return { show() {}, setMessage() {}, destroy() {} };
				},
			},
			"handlers/purchase": vi.fn(),
			jszip: JSZip,
			"utils/helpers": {},
			"utils/Url": { join },
			"utils/version": { isVersionGreater: (a, b) => a > b },
			"./config": { API_BASE: "https://fixture.invalid" },
			"./downloadProgress": formatDownloadProgress,
			"./extensionStore": { find: async () => undefined },
			"./installState": { new: async (id) => state(id) },
			"./loadPlugins": {
				loadPluginWithTimeout: load,
				LOADED_PLUGINS: load.loaded || new Set(),
			},
			"./platform": {},
			"./unzip": loadSourceModule("src/lib/unzip.js", {
				fileSystem: fsOperation,
				"utils/Url": { join },
			}),
		},
		{
			PLUGIN_DIR: PLUGINS,
			DATA_STORAGE: "file:///",
			device: { uuid: "fixture", version: "14" },
			BuildInfo: { packageName: "com.kite.editor" },
			window: { log: vi.fn() },
			console: { ...console, error() {}, warn() {} },
			strings: new Proxy({}, { get: (target, key) => key }),
		},
	).default(ZIP, "Stats");
}

/** Like the real one, with the content in place of its checksum. */
function state(id) {
	const known = states.get(id) || {};
	const next = {};
	const note = (name, data) => {
		next[name.toLowerCase()] = typeof data === "string" ? data : decode(data);
	};
	return {
		exists: (name) => name.toLowerCase() in (states.get(id) || {}),
		record: async (name, data) => note(name, data),
		// What the installer called before: it skipped what was the same.
		isUpdated: async (name, data) => {
			note(name, data);
			return known[name.toLowerCase()] !== next[name.toLowerCase()];
		},
		save: async () => states.set(id, next),
		clear: async () => states.delete(id),
	};
}

function phone(hangs) {
	return (...parts) => {
		const url = join(...parts);
		const under = () => [...disk.keys()].filter((it) => within(it, url));
		const write = async (at, data) => {
			if (full && at.endsWith(full)) throw new Error("No space");
			disk.set(at, typeof data === "string" ? bytes(data) : data);
		};
		return {
			exists: async () => disk.has(url),
			readFile: async (encoding) => {
				if (hangs && url === ZIP) return new Promise(() => {});
				if (url.startsWith("https://"))
					return { id: url.split("/").pop(), name: "Stats", version: "1" };
				if (!disk.has(url)) throw new Error(`Missing: ${url}`);
				return encoding === "json"
					? { version: "1", ...JSON.parse(decode(disk.get(url))) }
					: disk.get(url);
			},
			createDirectory: async (name) => disk.set(join(url, name), null),
			createFile: async (name) => write(join(url, name), ""),
			writeFile: async (data) => {
				if (!disk.has(url)) throw new Error(`Missing: ${url}`);
				await write(url, data);
			},
			delete: async () => [url, ...under()].forEach((it) => disk.delete(it)),
			lsDir: async () =>
				under()
					.filter((it) => !it.slice(url.length + 1).includes("/"))
					.map((it) => ({
						name: it.slice(url.length + 1),
						isDirectory: disk.get(it) === null,
					})),
		};
	};
}

function within(path, dir) {
	return path.startsWith(`${dir}/`);
}

function join(...parts) {
	return parts.reduce(
		(parent, child) =>
			`${parent.replace(/\/$/, "")}/${String(child).replace(/^\/+/, "")}`,
	);
}

function text(name) {
	return decode(disk.get(`${DIR}/${name}`));
}

function bytes(content) {
	return new TextEncoder().encode(content).buffer;
}

function decode(data) {
	return new TextDecoder().decode(data);
}
