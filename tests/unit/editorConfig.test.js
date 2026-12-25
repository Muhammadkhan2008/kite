import { EditorState } from "@codemirror/state";
import fileIndentation from "cm/fileIndentation";
import editorConfigGlob from "utils/editorConfigGlob";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { files, asked } = vi.hoisted(() => ({ files: new Map(), asked: [] }));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		async exists() {
			asked.push(url);
			return files.has(url);
		},
		readFile: async () => files.get(url),
	}),
}));
vi.mock("lib/settings", () => ({
	default: { value: { softTab: true, tabSize: 2, detectIndentation: true } },
}));
const { forgetEditorConfigs, readEditorConfig, tidyText } = await import(
	"lib/editorConfig"
);

const ROOT = "file:///storage/shop";

beforeEach(() => {
	files.clear();
	asked.length = 0;
	forgetEditorConfigs();
	vi.stubGlobal("addedFolder", [{ url: ROOT }]);
});

describe("which files a pattern means", () => {
	it.each([
		["*", "a/b/.hidden", true],
		["*.js", "a/b.js", true],
		["*.js", "a/b.jsx", false],
		["*.{js,ts}", "b.ts", true],
		["{package.json,.travis.yml}", "a/package.json", true],
		["{package.json,.travis.yml}", "package-json", false],
		["{a,b{c,d}}.x", "bd.x", true],
		["{single}.x", "{single}.x", true],
		["{single}.x", "single.x", false],
		["lib/**.js", "lib/a/b.js", true],
		["lib/**/x.js", "lib/x.js", true],
		["lib/*.js", "lib/a/b.js", false],
		["lib/*.js", "src/lib/a.js", false],
		["/top.js", "top.js", true],
		["/top.js", "a/top.js", false],
		["/{a,b}.js", "b.js", true],
		["file{8..12}.txt", "file10.txt", true],
		["file{8..12}.txt", "file13.txt", false],
		["[!a]b.c", "cb.c", true],
		["[!a]b.c", "ab.c", false],
		["[ab]?.c", "bz.c", true],
		["a\\*b", "a*b", true],
		["a\\*b", "axb", false],
		["a+(b).c", "a+(b).c", true],
		["Makefile", "sub/Makefile", true],
	])("%s and %s: %s", (glob, path, expected) => {
		expect(editorConfigGlob(glob).test(path)).toBe(expected);
	});
});

it("puts the nearer file and the later section first, up to root = true", async () => {
	files.set("file:///storage/.editorconfig", "[*]\nindent_size = 9\n");
	files.set(
		`${ROOT}/.editorconfig`,
		"# ours\r\nroot = true\r\n\r\n[*]\r\nindent_style = space\r\nindent_size = 4\r\ntrim_trailing_whitespace = true\r\nmax_line_length: 100\r\n[*.md]\r\ntrim_trailing_whitespace = false\r\n",
	);
	files.set(`${ROOT}/web/.editorconfig`, "[*.JS]\n[*.js]\nIndent_Size = 2\n");
	expect(await optionsOf("web/my%20app.js")).toEqual({
		softTab: true,
		tabSize: 2,
		trimsLines: true,
		lineWidth: 100,
	});
	expect(await optionsOf("README.md")).toEqual({
		softTab: true,
		tabSize: 4,
		trimsLines: false,
		lineWidth: 100,
	});
	expect(asked).not.toContain("file:///storage/.editorconfig");
});

it("does not look into folders that are not an open project", async () => {
	files.set("file:///other/.editorconfig", "[*]\nindent_size = 9\n");
	const file = { uri: "file:///other/a.js" };
	await readEditorConfig(file);
	expect(file.editorConfig).toBeNull();
	expect(asked).toEqual([]);
});

it("says nothing about values it does not know", async () => {
	files.set(
		`${ROOT}/.editorconfig`,
		"[*]\nindent_style = unset\nindent_size = tab\ntab_width = 8\nmax_line_length = off\ninsert_final_newline = maybe\n",
	);
	expect(await optionsOf("a.js")).toEqual({ tabSize: 8 });
});

it("goes before what the file itself uses, for the Tab key", () => {
	const doc = EditorState.create({ doc: "a {\n  b\n}\nc {\n  d\n}\n" }).doc;
	const file = { filename: "a.css", session: { doc } };
	expect(fileIndentation(file)).toEqual({ softTab: true, tabSize: 2 });
	file.editorConfig = { softTab: true, tabSize: 4 };
	expect(fileIndentation(file)).toEqual({ softTab: true, tabSize: 4 });
	file.editorConfig = { softTab: false };
	expect(fileIndentation(file)).toEqual({ softTab: false, tabSize: 2 });
});

it("tidies a text only as far as it was asked to", () => {
	const text = "a \t\n  b\n \nc";
	expect(tidyText(text)).toBe(text);
	expect(tidyText(text, { trimsLines: true })).toBe("a\n  b\n\nc");
	expect(tidyText(text, { endsWithBreak: true })).toBe(`${text}\n`);
	expect(tidyText(text, { endsWithBreak: false })).toBe(text);
	expect(tidyText("", { endsWithBreak: true })).toBe("");
	const long = `${" ".repeat(300_000)}x`;
	expect(tidyText(long, { trimsLines: true })).toBe(long);
});

async function optionsOf(path) {
	const file = { uri: `${ROOT}/${path}` };
	await readEditorConfig(file);
	return file.editorConfig;
}
