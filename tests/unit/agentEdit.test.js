import { describe, expect, it } from "vitest";
import findEdit, { closestLines } from "../../src/agent/findEdit";

const PYTHON = [
	"def total(items):",
	"    sum = 0",
	"    for item in items:",
	"        sum += item",
	"    return sum",
	"",
	"def main():",
	"    print(total([1]))",
	"",
].join("\n");

/** The file after the edit, or null when no place was found. */
function edited(text, wanted, replacement) {
	const edits = findEdit(text, wanted, replacement);
	if (edits.length !== 1) return null;
	const [{ from, to, insert }] = edits;
	return text.slice(0, from) + insert + text.slice(to);
}

describe("the place a model wants to change", () => {
	it("is the exact text first, and every exact place is known", () => {
		expect(findEdit("a b a", "a", "c")).toEqual([
			{ from: 0, to: 1, insert: "c" },
			{ from: 4, to: 5, insert: "c" },
		]);
		expect(edited(PYTHON, "sum = 0", "sum = 1")).toContain("    sum = 1\n");
	});

	it("is found although spaces at line ends or line numbers differ", () => {
		const spaced = PYTHON.replace("sum = 0", "sum = 0  ");
		expect(
			edited(
				spaced,
				"    sum = 0\n    for item in items:",
				"    sum = 5\n    for item in items:",
			),
		).toBe(PYTHON.replace("sum = 0", "sum = 5"));
		expect(
			edited(
				PYTHON,
				"2\t    sum = 0\n3\t    for item in items:",
				"    sum = 5",
			),
		).toBe(PYTHON.replace("sum = 0\n    for item in items:", "sum = 5"));
	});

	it("keeps the file's own indentation", () => {
		// Two spaces in the answer, four in the file.
		expect(
			edited(
				PYTHON,
				"  for item in items:\n    sum += item\n  return sum\n",
				"  for item in items:\n    if item:\n      sum += item\n  return sum\n",
			),
		).toBe(
			PYTHON.replace(
				"        sum += item",
				"        if item:\n            sum += item",
			),
		);
		// Spaces in the answer, tabs in the file.
		const tabs = "if (a) {\n\tif (b) {\n\t\tgo();\n\t}\n}\n";
		expect(
			edited(
				tabs,
				"  if (b) {\n    go();\n  }",
				"  if (b) {\n    if (c) {\n      go();\n    }\n  }",
			),
		).toBe("if (a) {\n\tif (b) {\n\t\tif (c) {\n\t\t\tgo();\n\t\t}\n\t}\n}\n");
		// The answer starts at the left edge.
		expect(edited("  a: {\n    b: 1,\n  }", "a: {\n  b: 1,\n}", "a: {}")).toBe(
			"  a: {}",
		);
	});

	it("is never guessed", () => {
		// Twice there, but for the spaces.
		expect(findEdit("\tgo();\n\t\tgo();\n", "  go();\n", "x")).toEqual([]);
		// All lines at the left edge: a new line could belong anywhere.
		expect(
			findEdit(PYTHON, "for item in items:\nsum += item", "for x in items:"),
		).toEqual([]);
		expect(findEdit(PYTHON, "return total", "x")).toEqual([]);
		expect(findEdit("a\n\n\nb", " \n ", "x")).toEqual([]);
	});

	it("is shown with line numbers when it was not found", () => {
		expect(
			closestLines(PYTHON, "    for item in items:\n        sum = sum + item"),
		).toBe(
			"2\t    sum = 0\n3\t    for item in items:\n4\t        sum += item\n5\t    return sum",
		);
		expect(closestLines(PYTHON, "class Shop:")).toBe("");
	});
});
