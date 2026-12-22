import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import searchRegex from "../../src/sidebarApps/searchInFiles/searchRegex";

const found = (text, search, options) =>
	[...text.matchAll(searchRegex(search, options))].map((it) => it.index);

describe("whole word", () => {
	const wholeWord = { wholeWord: true };

	it("finds a word of any language, not a part of one", () => {
		expect(found("cat concat cats cat_ cat", "cat", wholeWord)).toEqual([
			0, 21,
		]);
		expect(found("اردو اردوزبان", "اردو", wholeWord)).toEqual([0]);
		expect(found("résumé sum", "sum", wholeWord)).toEqual([7]);
	});

	it("finds text that starts or ends with a sign", () => {
		expect(found("a $price $prices", "$price", wholeWord)).toEqual([2]);
		expect(found("run() rerun()", "run()", wholeWord)).toEqual([0]);
	});

	it("holds for every choice of an expression", () => {
		const options = { wholeWord: true, regExp: true };
		expect(found("one twofold bone", "one|two", options)).toEqual([0]);
	});
});

it("takes signs as they are unless it is an expression", () => {
	expect(found("a.b axb", "a.b", {})).toEqual([0]);
	expect(found("a.b axb", "a.b", { regExp: true })).toEqual([0, 4]);
	expect(found("Ab ab", "ab", { caseSensitive: true })).toEqual([3]);
	expect(() => searchRegex("(", { regExp: true })).toThrow(SyntaxError);
});

describe("replacing in a file on a server", () => {
	const source = readFileSync(
		new URL("../../src/sidebarApps/searchInFiles/worker.js", import.meta.url),
		"utf8",
	).replace(/^import .*;\n/gm, "");

	function replaced(content, search, replace, options) {
		let text;
		const context = vm.createContext({
			self: { postMessage: ({ data }) => (text = data.text) },
			job: {
				file: {},
				content,
				search: searchRegex(search, options),
				replace,
				options,
			},
		});
		vm.runInContext(`${source}\nreplaceInFile(job);`, context);
		return text;
	}

	it("writes the new text as it was typed", () => {
		expect(replaced("cost: 5", "5", "$$5 ($&, $1)", {})).toBe(
			"cost: $$5 ($&, $1)",
		);
	});

	it("fills in the groups of an expression", () => {
		expect(replaced("a-b", "(\\w)-(\\w)", "$2-$1", { regExp: true })).toBe(
			"b-a",
		);
	});
});
