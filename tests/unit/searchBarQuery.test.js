// @vitest-environment happy-dom
import {
	findNext,
	getSearchQuery,
	replaceAll,
	SearchQuery,
	search,
	setSearchQuery,
} from "@codemirror/search";
import { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { default: searchQuery, countMatches } = await import("cm/searchQuery");

const editor = (doc) => new EditorView({ doc, extensions: [search()] });

function look(view, ...query) {
	view.dispatch({ effects: setSearchQuery.of(searchQuery(...query)) });
	return view;
}

describe("the search bar", () => {
	it("finds what was typed, also with a backslash", () => {
		const view = look(editor('cd("C:\\new\\table");\nend'), "C:\\new\\table");
		expect(findNext(view)).toBe(true);
		const { from, to } = view.state.selection.main;
		expect(view.state.sliceDoc(from, to)).toBe("C:\\new\\table");
	});

	it("writes what was typed, not a line break", () => {
		const view = look(editor("PATH here"), "PATH", {}, "C:\\new\\table");
		replaceAll(view);
		expect(view.state.doc.toString()).toBe("C:\\new\\table here");
	});

	it("still knows line breaks and groups in a regular expression", () => {
		const view = look(
			editor("a=1;b=2"),
			"(\\w)=(\\d);?",
			{ regExp: true },
			"$2:$1\\n",
		);
		replaceAll(view);
		expect(view.state.doc.toString()).toBe("1:a\n2:b\n");
	});

	it("counts matches that touch each other", () => {
		const view = look(editor("abababab"), "ab");
		const seen = [];
		for (let i = 0; i < 4; i++) {
			findNext(view);
			const found = countMatches(view.state, getSearchQuery(view.state), 999);
			seen.push(`${found.position} of ${found.total}`);
		}
		expect(seen.sort()).toEqual(["1 of 4", "2 of 4", "3 of 4", "4 of 4"]);
		expect(
			countMatches(view.state, new SearchQuery({ search: "ab" }), 3),
		).toMatchObject({ total: 3, limited: true });
	});
});

describe("the arrow keys in the search bar", () => {
	let history;

	beforeEach(async () => {
		localStorage.clear();
		vi.resetModules();
		({ default: history } = await import("lib/searchHistory"));
		for (const it of ["first", "second", "third"]) history.addToHistory(it);
	});

	it("go back from the newest search and return to what was typed", () => {
		const up = (now) => history.navigateSearchUp(now);
		const down = (now) => history.navigateSearchDown(now);
		expect([up("new"), up("third"), up("second"), up("first")]).toEqual([
			"third",
			"second",
			"first",
			"first",
		]);
		expect([down("first"), down("second"), down("third"), down("new")]).toEqual(
			["second", "third", "new", "new"],
		);
	});

	it("do the same for replacements", () => {
		expect(history.navigateReplaceUp("x")).toBe("third");
		expect(history.navigateReplaceUp("third")).toBe("second");
		expect(history.navigateReplaceDown("second")).toBe("third");
		expect(history.navigateReplaceDown("third")).toBe("x");
	});

	it("keep the spaces that were searched for", () => {
		history.addToHistory("  return");
		expect(history.navigateSearchUp("")).toBe("  return");
	});
});
