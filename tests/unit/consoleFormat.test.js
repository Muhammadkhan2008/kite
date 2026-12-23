// @vitest-environment happy-dom
import { applyStyle, formatMessage, preview, tableOf } from "lib/consoleFormat";
import { expect, it } from "vitest";

const texts = (args) => formatMessage(args).parts.map((it) => it.text);

it("puts values into a message the way browsers do", () => {
	const item = { id: 5 };
	expect(texts(["%s is %d, %f of 100%%", "<b>Ali</b>", "7.9", "0.5x"])).toEqual(
		["<b>Ali</b>", " is ", "7", ", ", "0.5", " of 100", "%"],
	);
	expect(formatMessage(["user %o", item, "more"])).toEqual({
		parts: [{ text: "user ", style: "" }, { value: item }],
		rest: ["more"],
	});
	expect(
		formatMessage(["%cred %cbig", "color: red", "font-size: 2em"]),
	).toEqual({
		parts: [
			{ text: "red ", style: "color: red" },
			{ text: "big", style: "font-size: 2em" },
		],
		rest: [],
	});
	expect(texts(["%s and %s", "one"])).toEqual(["one", " and %s"]);
	expect(texts(["%d %d", Symbol("x"), {}])).toEqual(["NaN", " ", "NaN"]);
});

it("leaves a message without values as it is", () => {
	expect(formatMessage(["100%% %s"])).toEqual({
		parts: [],
		rest: ["100%% %s"],
	});
	expect(formatMessage([{ a: 1 }, "x"]).rest).toEqual([{ a: 1 }, "x"]);
});

it.each([
	[[1, "two", null], 'Array(3) [1, "two", null]'],
	[
		{ a: 1, b: { c: 2 }, d: [], e: [1] },
		"{a: 1, b: {…}, d: Array(0) [], e: Array(1) […]}",
	],
	[Object.create(null), "{}"],
	[{ constructor: "own" }, '{constructor: "own"}'],
	[new Map([["a", 1]]), 'Map(1) {"a" => 1}'],
	[new Set([1, 2]), "Set(2) {1, 2}"],
	[new Uint8Array(2), "Uint8Array(2) [0, 0]"],
	[new Date(0), "1970-01-01T00:00:00.000Z"],
	[new Date("x"), "Invalid Date"],
	[new TypeError("bad"), "TypeError: bad"],
	[/a+/g, "/a+/g"],
	[10n, "10n"],
	[Symbol("s"), "Symbol(s)"],
	[undefined, "undefined"],
	[
		Array.from({ length: 9 }, (_, i) => i),
		"Array(9) [0, 1, 2, 3, 4, 5, 6, 7, …]",
	],
	[class Dog {}, "class Dog"],
	[function add() {}, "ƒ add()"],
	[
		new (class Cart {
			items = 2;
		})(),
		"Cart {items: 2}",
	],
])("says what %o is", (value, text) => {
	expect(preview(value)).toBe(text);
});

it("asks no getter and survives values that refuse", () => {
	let asked = 0;
	const value = {
		get price() {
			asked++;
			return 1;
		},
	};
	expect(preview(value)).toBe("{price: (...)}");
	expect(asked).toBe(0);
	const { proxy, revoke } = Proxy.revocable({}, {});
	revoke();
	expect(preview(proxy)).toBe("Object");
});

it("makes a table of rows, of lists and of plain values", () => {
	expect(
		tableOf([
			{ a: 1, b: "x" },
			{ a: 2, c: null },
		]),
	).toEqual([
		["(index)", "a", "b", "c"],
		["0", "1", '"x"', ""],
		["1", "2", "", "null"],
	]);
	expect(tableOf({ x: 5 })).toEqual([
		["(index)", "Value"],
		["x", "5"],
	]);
	expect(tableOf("text")).toBeNull();
});

it("a style changes the text, not its place", () => {
	const $part = document.createElement("span");
	applyStyle($part, "color: red; position: fixed; font-weight: bold");
	expect($part.style.color).toBe("red");
	expect($part.style.fontWeight).toBe("bold");
	expect($part.style.position).toBe("");
});
