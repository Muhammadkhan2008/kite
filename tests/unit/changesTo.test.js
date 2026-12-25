import { EditorState } from "@codemirror/state";
import replaceText from "cm/replaceText";
import changesTo from "utils/changesTo";
import { expect, it } from "vitest";

const turn = (before, after, anchor = 0) => {
	const state = EditorState.create({ doc: before, selection: { anchor } });
	return state.update(replaceText(state, after)).state;
};

it("keeps the cursor at its word when a file is formatted", () => {
	const before = "function a(){\n  if(x){\n    go( 1 )\n  }\n}\nlast()\n";
	const after = "function a() {\n\tif (x) {\n\t\tgo(1);\n\t}\n}\n\nlast();\n";
	const wordAt = ({ doc, selection: { main } }) =>
		doc.sliceString(main.head, main.head + 4);
	for (const word of ["go( ", "last"]) {
		const state = turn(before, after, before.indexOf(word));
		expect(state.doc.toString()).toBe(after);
		expect(wordAt(state).slice(0, 2)).toBe(word.slice(0, 2));
	}
});

it("keeps the cursor when every line becomes three", () => {
	const lines = Array.from({ length: 400 }, (_, at) => at);
	const before = lines.map((at) => `function f${at}(a,b){return a+b+${at}}`);
	const after = lines.map(
		(at) => `function f${at}(a, b) {\n  return a + b + ${at};\n}`,
	);
	const text = before.join("\n");
	const state = turn(text, after.join("\n"), text.indexOf("b+150}"));
	const { head } = state.selection.main;
	expect(state.sliceDoc(head, head + 9)).toBe("b + 150;\n");
});

it("touches only the lines that differ", () => {
	const lines = Array.from({ length: 5000 }, (_, at) => `line ${at}`);
	const doc = EditorState.create({ doc: lines.join("\n") }).doc;
	const changed = lines.with(70, "line seventy").toSpliced(4000, 1);
	const changes = changesTo(doc, changed.join("\r\n"));
	expect(changes).toHaveLength(2);
	expect(changes[0].insert).toBe("seventy");
	expect(changesTo(doc, lines.join("\n"))).toEqual([]);
});

it("does not part an emoji", () => {
	const doc = EditorState.create({ doc: "a \u{1F600} b" }).doc;
	const [{ insert, from, to }] = changesTo(doc, "a \u{1F601} b");
	expect([insert, from, to]).toEqual(["\u{1F601}", 2, 4]);
	const [end] = changesTo(
		EditorState.create({ doc: "\u{1F600}" }).doc,
		"\u{1FA00}",
	);
	expect(end).toEqual({ from: 0, to: 2, insert: "\u{1FA00}" });
});

it("always ends with exactly the new text", () => {
	const words = ["", "a", "b", "\ta", "  a", "a;", "}", "\u{1F600}"];
	let seed = 7;
	const random = (most) => {
		seed = (seed * 48271) % 2147483647;
		return seed % most;
	};
	const text = () =>
		Array.from({ length: random(9) }, () => words[random(words.length)]).join(
			"\n",
		);
	for (let round = 0; round < 20000; round++) {
		const [before, after] = [text(), text()];
		expect(turn(before, after).doc.toString()).toBe(after);
	}
	const long = (indent) =>
		Array.from({ length: 3000 }, (_, at) => `${indent}${at * random(9)}`);
	const after = long("\t").join("\n");
	expect(turn(long("  ").join("\n"), after).doc.toString()).toBe(after);
});
