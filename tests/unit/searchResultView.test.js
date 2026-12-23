// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";

vi.mock("lib/fonts", () => ({ default: { family: (name) => name } }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("utils/helpers", () => ({ default: { getIconForFile: () => "file" } }));

const { createSearchResultView } = await import(
	"sidebarApps/searchInFiles/cmResultView"
);
const { default: searchRegex } = await import(
	"sidebarApps/searchInFiles/searchRegex"
);

function marked(lines, search, options) {
	const container = document.createElement("div");
	document.body.append(container);
	const result = createSearchResultView(container, {
		getRegex: () => searchRegex(search, options),
	});
	result.setValue(
		`shop.js\n${lines.map((l, i) => `\t${i + 1}: ${l}`).join("\n")}`,
	);
	return [...container.querySelectorAll(".cm-match")].map(
		($match) =>
			`${$match.previousSibling?.textContent.slice(-1)}${$match.textContent}${$match.nextSibling?.textContent.slice(0, 1) ?? ""}`,
	);
}

it("marks the whole words that were found, and no others", () => {
	const lines = ["`${price}`", "prices", "la prix قیمت", "قیمتیں"];
	expect(marked(lines, "price", { wholeWord: true })).toEqual(["{price}"]);
	expect(marked(lines, "قیمت", { wholeWord: true })).toEqual([" قیمت"]);
});

it("marks parts of words and regular expressions", () => {
	expect(marked(["prices"], "PRICE", {})).toEqual([" prices"]);
	expect(marked(["prices"], "PRICE", { caseSensitive: true })).toEqual([]);
	expect(marked(["a1 b22"], "\\d+", { regExp: true })).toEqual(["a1 ", "b22"]);
});
