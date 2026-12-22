import JSZip from "jszip";
import { expect, it, vi } from "vitest";
import formatDownloadProgress from "../../src/lib/downloadProgress.js";
import { loadSourceModule } from "../helpers/loadSourceModule";

it("installs a dependency that has its own dependency", async () => {
	const fixture = await setup();
	await fixture.install("file:///parent.zip");
	expect(fixture.confirm.mock.calls[0][1]).toMatch(
		/<br \/><br \/>Nested, Direct$/,
	);
	expect(fixture.downloads).toEqual(["nested", "direct"]);
	expect(fixture.loaded.mock.calls).toEqual([
		["nested", true],
		["direct", true],
		["parent", true],
	]);
});

it("installs a dependency whose own dependency is already up to date", async () => {
	const fixture = await setup({ installedNestedVersion: "1.0.0" });
	await fixture.install("file:///parent.zip");
	expect(fixture.confirm.mock.calls[0][1]).toMatch(/<br \/><br \/>Direct$/);
	expect(fixture.downloads).toEqual(["direct"]);
	expect(fixture.loaded.mock.calls).toEqual([
		["direct", true],
		["parent", true],
	]);
});

it.each([
	"..",
	"../settings",
	"a/b",
	"a\\\\b",
	"",
])("refuses an extension whose id is %j, which is not a folder name", async (id) => {
	const fixture = await setup({ parentId: id });
	const before = [...fixture.files.keys()];
	await fixture.install("file:///parent.zip").catch(() => {});
	expect([...fixture.files.keys()]).toEqual(before);
	expect(fixture.loaded).not.toHaveBeenCalled();
});

it("takes a dependency from Kite's own store first", async () => {
	const fixture = await setup({ inOwnStore: ["direct"] });
	await fixture.install("file:///parent.zip");
	expect(fixture.confirm.mock.calls[0][1]).toMatch(/<br \/><br \/>Direct$/);
	expect(fixture.downloads).toEqual([]);
	expect(fixture.loaded.mock.calls).toEqual([
		["direct", true],
		["parent", true],
	]);
});

it("does not tell the other store which phone this is", async () => {
	const fixture = await setup();
	await fixture.install("file:///parent.zip");
	expect(fixture.requests.length).toBeGreaterThan(1);
	expect(fixture.requests.join()).not.toContain("phone-id");
	const ids = fixture.requests.map((url) => url.match(/device=(\w+)/)[1]);
	expect(new Set(ids).size).toBe(ids.length);
});

async function setup({
	installedNestedVersion,
	parentId = "parent",
	inOwnStore = [],
} = {}) {
	const platform = loadSourceModule(
		"src/lib/platform.js",
		{},
		{ Bridge: { platformId: "ios" } },
	).default;
	const manifests = {
		direct: {
			id: "direct",
			name: "Direct",
			main: "main.js",
			version: "1.0.0",
			price: 0,
			dependencies: ["nested"],
		},
		nested: {
			id: "nested",
			name: "Nested",
			main: "main.js",
			version: "1.0.0",
			price: 0,
		},
	};
	const pluginZip = async (manifest) => {
		const zip = new JSZip();
		zip.file("plugin.json", JSON.stringify(manifest));
		zip.file("main.js", "");
		return zip.generateAsync({ type: "uint8array" });
	};
	const files = new Map([
		["file:///plugins", null],
		[
			"file:///parent.zip",
			await pluginZip({
				id: parentId,
				main: "main.js",
				dependencies: parentId === "parent" ? ["direct"] : undefined,
			}),
		],
	]);
	if (installedNestedVersion) {
		files.set("file:///plugins/nested", null);
		files.set(
			"file:///plugins/nested/plugin.json",
			JSON.stringify({ id: "nested", version: installedNestedVersion }),
		);
	}
	for (const id of inOwnStore) {
		files.set(`file:///store/${id}.zip`, await pluginZip(manifests[id]));
	}
	const downloads = [];
	const requests = [];
	const join = (...parts) =>
		parts.reduce(
			(parent, child) =>
				`${parent.replace(/\/$/, "")}/${String(child).replace(/^\/+/, "")}`,
		);
	const fsOperation = (...parts) => {
		const url = join(...parts);
		return {
			exists: async () => files.has(url),
			readFile: async (encoding) => {
				const api = "https://fixture.invalid/plugin/";
				if (url.startsWith(`${api}download/`)) {
					const id = url.slice(`${api}download/`.length).split("?")[0];
					downloads.push(id);
					requests.push(url);
					if (!manifests[id]) throw new Error(`404 ${url}`);
					return pluginZip(manifests[id]);
				}
				if (url.startsWith(api)) return manifests[url.slice(api.length)];
				if (!files.has(url)) throw new Error(`Missing fixture: ${url}`);
				const data = files.get(url);
				return encoding === "json" ? JSON.parse(data) : data;
			},
			createDirectory: async (name) => files.set(join(url, name), null),
			createFile: async (name) => files.set(join(url, name), ""),
			writeFile: async (data) => files.set(url, data),
			delete: async () => files.delete(url),
			lsDir: async () => [],
		};
	};
	const confirm = vi.fn(async () => true);
	const loaded = vi.fn();
	const install = loadSourceModule(
		"src/lib/installPlugin.js",
		{
			fileSystem: fsOperation,
			"dialogs/alert": vi.fn(),
			"dialogs/confirm": confirm,
			"dialogs/loader": {
				create: () => ({ show() {}, setMessage() {}, destroy() {} }),
			},
			"handlers/purchase": vi.fn(),
			jszip: JSZip,
			"utils/helpers": { uuid: () => `random${requests.length}` },
			"utils/Url": { join },
			"utils/version": { isVersionGreater: (a, b) => a > b },
			"./config": { API_BASE: "https://fixture.invalid" },
			"./downloadProgress": formatDownloadProgress,
			"./extensionStore": {
				find: async (id) =>
					inOwnStore.includes(id)
						? { id, name: manifests[id].name }
						: undefined,
				resolveDownload: async ({ id }) => `file:///store/${id}.zip`,
			},
			"./installState": {
				new: async () => ({
					exists: () => false,
					record: async () => {},
					save: async () => {},
					clear: async () => {},
				}),
			},
			"./loadPlugins": {
				loadPluginWithTimeout: loaded,
				LOADED_PLUGINS: new Set(),
			},
			"./platform": platform,
			"./unzip": loadSourceModule("src/lib/unzip.js", {
				fileSystem: fsOperation,
				"utils/Url": { join },
			}),
		},
		{
			PLUGIN_DIR: "file:///plugins",
			DATA_STORAGE: "file:///",
			device: { uuid: "phone-id", version: "18.6" },
			BuildInfo: { packageName: "com.foxdebug.acode" },
			window: { log: vi.fn() },
			strings: new Proxy({}, { get: (target, key) => key }),
		},
	).default;
	return { install, confirm, downloads, files, loaded, requests };
}
