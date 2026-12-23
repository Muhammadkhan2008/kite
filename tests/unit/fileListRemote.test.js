import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ disk: {}, addedFolder: [] }));

vi.mock("fileSystem", () => ({
	default: (url) => ({
		lsDir: async () => mocks.disk[url] ?? [],
		stat: async () => ({
			name: url.split("/").pop(),
			isDirectory: url in mocks.disk,
		}),
	}),
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ addedFolder: mocks.addedFolder }));
vi.mock("lib/fileIndex", () => ({
	default: { supports: () => false, whenReady: async () => {} },
}));
vi.mock("lib/settings", () => ({
	default: {
		value: { excludeFolders: ["**/node_modules/**"], maxRetryCount: 0 },
	},
}));

const ROOT = "sftp://me@server/site";
let list;

const entry = (url, isDirectory = false) => ({
	url: `${ROOT}/${url}`,
	name: url.split("/").pop(),
	isDirectory,
});
const paths = async () => {
	await list.whenReady();
	return list
		.default()
		.map(({ url, path }) => `${path} ${url.slice(ROOT.length)}`)
		.sort();
};

beforeEach(async () => {
	vi.resetModules();
	globalThis.window = { log() {} };
	mocks.addedFolder.splice(0, 9, { url: ROOT, title: "site", listFiles: true });
	for (const key of Object.keys(mocks.disk)) delete mocks.disk[key];
	mocks.disk[ROOT] = [entry("css", true), entry("index.html")];
	mocks.disk[`${ROOT}/css`] = [entry("css/a.css")];
	list = await import("lib/fileList");
	await list.addRoot({ url: ROOT, name: "site" });
});

it("knows the files of a folder on a server", async () => {
	expect(await paths()).toEqual([
		"site/css/a.css /css/a.css",
		"site/index.html /index.html",
	]);
});

it("forgets the old addresses when a folder gets another name", async () => {
	await list.whenReady();
	mocks.disk[`${ROOT}/style`] = [entry("style/a.css")];
	delete mocks.disk[`${ROOT}/css`];
	list.rename(`${ROOT}/css`, `${ROOT}/style`);
	await vi.waitFor(async () =>
		expect(await paths()).toEqual([
			"site/index.html /index.html",
			"site/style/a.css /style/a.css",
		]),
	);
});

it("follows a file into another folder", async () => {
	await list.whenReady();
	list.rename(`${ROOT}/index.html`, `${ROOT}/css/index.html`);
	await vi.waitFor(async () =>
		expect(await paths()).toEqual([
			"site/css/a.css /css/a.css",
			"site/css/index.html /css/index.html",
		]),
	);
});

it("lists a new file once, also when it is told twice", async () => {
	await list.whenReady();
	await list.append(ROOT, `${ROOT}/new.js`);
	await list.append(ROOT, `${ROOT}/new.js`);
	expect((await paths()).filter((it) => it.includes("new.js"))).toHaveLength(1);
});

it("does not look into an excluded folder that is new", async () => {
	await list.whenReady();
	mocks.disk[`${ROOT}/node_modules`] = [entry("node_modules/x.js")];
	await list.append(ROOT, `${ROOT}/node_modules`);
	expect(await paths()).not.toContain(
		"site/node_modules/x.js /node_modules/x.js",
	);
});
