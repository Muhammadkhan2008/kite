import { readFileSync } from "node:fs";
import { Text } from "@codemirror/state";
import { beforeEach, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ value: {} }));
vi.mock("lib/settings", () => ({ default: settings }));

import fileIndentation from "cm/fileIndentation";
import detectIndent from "utils/detectIndent";

const of = (text) => detectIndent(text.split("\n"));
const file = (filename, text) => ({
	filename,
	session: { doc: Text.of(text.split("\n")) },
});

beforeEach(() => {
	settings.value = { softTab: true, tabSize: 2 };
});

it.each([
	["tabs", "a:\n\tb\n\t\tc\n", { softTab: false }],
	["two", "a {\n  b {\n    c\n  }\n}", { softTab: true, tabSize: 2 }],
	[
		"four",
		"def a():\n    if b:\n        c()\n    d()\n",
		{ softTab: true, tabSize: 4 },
	],
	["three", "a\n   b\n      c\n   b", { softTab: true, tabSize: 3 }],
	["one block", "def a():\n    pass", { softTab: true, tabSize: 4 }],
	["nothing", "one\ntwo\n\nthree", null],
	["empty", "", null],
	["a comment's stars", "/**\n * one\n * two\n */\nlet a;", null],
	[
		"tabs, with a line that is set up with spaces",
		"a(\n\tb,\n\tc);\n  d",
		{ softTab: false },
	],
	[
		"two levels at once",
		"a\n    b\nc\n  d\ne\n    f\n",
		{ softTab: true, tabSize: 2 },
	],
])("reads %s", (_, text, expected) => {
	expect(of(text)).toEqual(expected);
});

it("knows how real files are indented", () => {
	const read = (path) => of(readFileSync(path, "utf8"));
	expect(read("src/lib/editorManager.js")).toEqual({ softTab: false });
	expect(read("platforms/android/app/build.gradle.kts")).toEqual({
		softTab: true,
		tabSize: 4,
	});
	expect(read(".github/workflows/device-tests.yml")).toEqual({
		softTab: true,
		tabSize: 2,
	});
});

it("goes by the file, then by its kind, then by the settings", () => {
	const python = file("a.py", "def a():\n    pass\n");
	expect(fileIndentation(python)).toEqual({ softTab: true, tabSize: 4 });
	settings.value = { softTab: false, tabSize: "8" };
	expect(fileIndentation(python)).toEqual({ softTab: true, tabSize: 4 });
	expect(fileIndentation(file("a.py", ""))).toEqual({
		softTab: false,
		tabSize: 8,
	});
	expect(fileIndentation()).toEqual({ softTab: false, tabSize: 8 });

	settings.value = { softTab: true, tabSize: 4 };
	const tabs = { softTab: false, tabSize: 4 };
	for (const name of ["Makefile", "GNUmakefile", "main.go", "go.mod"])
		expect(fileIndentation(file(name, ""))).toEqual(tabs);
	expect(fileIndentation(file("makefiles.py", "")).softTab).toBe(true);
	expect(fileIndentation({ filename: "a.js", session: null })).toEqual({
		softTab: true,
		tabSize: 4,
	});

	settings.value = { softTab: true, tabSize: 2, detectIndentation: false };
	expect(fileIndentation(python)).toEqual({ softTab: true, tabSize: 2 });
	expect(fileIndentation(file("Makefile", "a:\n\tb"))).toEqual({
		softTab: true,
		tabSize: 2,
	});
});
