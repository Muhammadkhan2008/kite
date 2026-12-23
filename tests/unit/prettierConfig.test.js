import { beforeEach, expect, it, vi } from "vitest";

const { files, asked } = vi.hoisted(() => ({ files: new Map(), asked: [] }));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		lsDir: async () => {
			asked.push(url);
			const inside = `${url.replace(/\/$/, "")}/`;
			return [...files.keys()]
				.filter((it) => it.startsWith(inside))
				.map((it) => ({ name: it.slice(inside.length) }));
		},
		readFile: async () => files.get(url),
	}),
}));
vi.mock("utils/helpers", () => ({
	default: {
		parseJSON(text) {
			try {
				return JSON.parse(text);
			} catch {
				return null;
			}
		},
	},
}));
const { default: loadProjectConfig } = await import("lib/prettierConfig");

const ROOT = "file:///storage/shop";
const read = (path = "src/app.js") => loadProjectConfig(`${ROOT}/${path}`);

beforeEach(() => {
	files.clear();
	asked.length = 0;
	vi.stubGlobal("addedFolder", [{ url: ROOT }]);
});

it.each([
	[".prettierrc", "semi: false\nsingleQuote: true\n"],
	[".prettierrc.yaml", "# ours\nsemi: false\nsingleQuote: true\n"],
	[".prettierrc", '{ "semi": false, "singleQuote": true }'],
	[".prettierrc", '{\n\t// ours\n\t"semi": false,\n\t"singleQuote": true,\n}'],
	[".prettierrc.json5", "{ semi: false, singleQuote: true }"],
	["prettier.config.mjs", "export default { semi: false, singleQuote: true };"],
	[".prettierrc.js", "module.exports = { semi: !1, singleQuote: true };"],
	["package.json", '{"prettier": {"semi": false, "singleQuote": true}}'],
])("reads %s: %s", async (name, text) => {
	files.set(`${ROOT}/${name}`, text);
	expect(await read()).toEqual({ semi: false, singleQuote: true });
});

it("takes the settings that count for this file only", async () => {
	files.set(
		`${ROOT}/.prettierrc`,
		`semi: true
overrides:
  - files: "*.js"
    options: { semi: false }
  - files: ["src/old stuff/**"]
    excludeFiles: "*.ts"
    options: { tabWidth: 8 }
`,
	);
	expect(await read()).toEqual({ semi: false });
	expect(await read("src/app.css")).toEqual({ semi: true });
	expect(await read("src/old%20stuff/a/b.css")).toEqual({
		semi: true,
		tabWidth: 8,
	});
	expect(await read("src/old%20stuff/a.ts")).toEqual({ semi: true });
});

it.each([
	[".prettierrc.toml", "semi = false\n"],
	[".prettierrc.js", 'module.exports = require("@shop/prettier");'],
	[".prettierrc", "{ semi: "],
	["package.json", '{"prettier": "@shop/prettier"}'],
])("says that it cannot read %s: %s", async (name, text) => {
	files.set(`${ROOT}/${name}`, text);
	await expect(read()).rejects.toThrow(
		`Kite cannot read ${name}. Its settings are not used.`,
	);
});

it("an empty file and a package.json without settings are no mistakes", async () => {
	files.set(`${ROOT}/package.json`, '{"name": "shop"}');
	expect(await read()).toBeNull();
	files.set(`${ROOT}/.prettierrc`, "\n");
	expect(await read()).toEqual({});
});

it("looks from the file up to the project, with one question per folder", async () => {
	files.set(`${ROOT}/.prettierrc`, "semi: false");
	files.set(`${ROOT}/src/ui/.prettierrc`, "semi: true");
	expect(await read("src/ui/a.js")).toEqual({ semi: true });
	asked.length = 0;
	expect(await read("src/lib/a.js")).toEqual({ semi: false });
	expect(asked).toEqual([`${ROOT}/src/lib/`, `${ROOT}/src/`, `${ROOT}/`]);
	files.clear();
	asked.length = 0;
	expect(await read("src/lib/a.js")).toBeNull();
	expect(asked).toHaveLength(3);
});
