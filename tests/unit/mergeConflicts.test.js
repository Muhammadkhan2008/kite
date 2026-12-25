// @vitest-environment happy-dom
import { history, undo } from "@codemirror/commands";
import { EditorState, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("components/toast", () => ({ default: toast }));

const { default: mergeConflicts } = await import("cm/mergeConflicts");
const { default: findConflicts } = await import(
	"cm/mergeConflicts/findConflicts"
);
const ONE = `<<<<<<< HEAD
mine
=======
theirs
>>>>>>> other`;
let view;

afterEach(() => {
	view?.destroy();
	view = null;
	toast.mockClear();
});

function open(doc, extensions = []) {
	view = new EditorView({
		parent: document.body,
		state: EditorState.create({
			doc,
			extensions: [mergeConflicts(), history(), extensions],
		}),
	});
}
const text = () => view.state.doc.toString();
const buttons = (label) =>
	[...view.dom.querySelectorAll(".cm-conflict-bar button")].filter((it) =>
		it.textContent.startsWith(label),
	);

describe("reading the marks", () => {
	const read = (doc) => {
		const lines = Text.of(doc.split("\n"));
		return findConflicts(lines).map(({ current, incoming, names }) => ({
			current: lines.sliceString(current.from, current.to),
			incoming: lines.sliceString(incoming.from, incoming.to),
			names,
		}));
	};

	it("finds both sides, also an empty one and Git's diff3 style", () => {
		const doc = `a\n${ONE}\nb\n<<<<<<< HEAD\n||||||| base\nold\n=======\nnew\n=======\n>>>>>>> x y\n`;
		expect(read(doc)).toEqual([
			{
				current: "mine\n",
				incoming: "theirs\n",
				names: { current: "HEAD", incoming: "other" },
			},
			{
				current: "",
				incoming: "new\n=======\n",
				names: { current: "HEAD", incoming: "x y" },
			},
		]);
	});

	it("takes no other lines for marks", () => {
		for (const doc of [
			"Title\n=======\ntext",
			"<<<<<<< HEAD\nmine\n=======\n",
			"<<<<<<< HEAD\nmine\n>>>>>>> other",
			"=======\n>>>>>>> other",
			"<<<<<<<< a\n========\n>>>>>>>> b",
			"",
		]) {
			expect(read(doc), doc).toEqual([]);
		}
	});
});

describe("the buttons in the editor", () => {
	it("keep one side or both, and one Undo brings the marks back", () => {
		const doc = `a\n${ONE}\nb\n`;
		for (const [label, kept] of [
			["Current", "a\nmine\nb\n"],
			["Incoming", "a\ntheirs\nb\n"],
			["Both", "a\nmine\ntheirs\nb\n"],
		]) {
			open(doc);
			buttons(label)[0].click();
			expect(text()).toBe(kept);
			expect(buttons("")).toEqual([]);
			undo(view);
			expect(text()).toBe(doc);
			expect(buttons(label)).toHaveLength(1);
			view.destroy();
		}
		expect(toast).toHaveBeenCalledTimes(3);
	});

	it("still fit their conflict after lines above changed", () => {
		open(`${ONE}\n--\n${ONE.replace("mine", "mine 2")}\n`);
		expect(buttons("Next")).toHaveLength(2);
		view.dispatch({ changes: { from: 0, insert: "new line\n" } });
		buttons("Current")[1].click();
		expect(text()).toBe(`new line\n${ONE}\n--\nmine 2\n`);
		expect(toast).not.toHaveBeenCalled();
		expect(buttons("Next")).toEqual([]);
		buttons("Incoming")[0].click();
		expect(text()).toBe("new line\ntheirs\n--\nmine 2\n");
	});

	it("keep to their own conflict, as the canvas editor may not renew them", () => {
		open(`${ONE}\n${ONE.replace("theirs", "theirs 2")}\n`);
		const [, old] = buttons("Incoming");
		buttons("Current")[0].click();
		old.click();
		expect(text()).toBe("mine\ntheirs 2\n");
		old.click();
		expect(text()).toBe("mine\ntheirs 2\n");
	});

	it("go to the next conflict, and from the last to the first", () => {
		open(`${ONE}\n--\n${ONE}\n`);
		buttons("Next")[0].click();
		const second = text().lastIndexOf("<<<<<<<");
		expect(view.state.selection.main.head).toBe(second);
		buttons("Next")[1].click();
		expect(view.state.selection.main.head).toBe(0);
	});

	it("come when the text is loaded or the marks are typed", () => {
		open("");
		expect(buttons("")).toEqual([]);
		view.dispatch({ changes: { from: 0, insert: `${ONE.slice(0, -13)}` } });
		expect(buttons("")).toEqual([]);
		for (const letter of ">>>>>>> other") {
			view.dispatch({ changes: { from: text().length, insert: letter } });
		}
		expect(buttons("Current")).toHaveLength(1);
	});

	it("are not there in a file that cannot be changed", () => {
		open(ONE, EditorState.readOnly.of(true));
		expect(buttons("")).toEqual([]);
		expect(view.dom.querySelectorAll(".cm-conflict-current")).toHaveLength(1);
	});
});
