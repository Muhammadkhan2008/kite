// @vitest-environment happy-dom
import { beforeEach, expect, it } from "vitest";
import clearSelectionIn from "../../src/utils/clearSelectionIn";

const selected = () => String(document.getSelection());
const select = (id) =>
	document.getSelection().selectAllChildren(document.getElementById(id));

beforeEach(() => {
	document.body.innerHTML = "<div id=editor>code</div><div id=chat>text</div>";
});

it("clears a selection in the editor", () => {
	select("editor");
	clearSelectionIn(document.getElementById("editor"));
	expect(selected()).toBe("");
});

it("leaves the field alone that the user types in", () => {
	select("chat");
	clearSelectionIn(document.getElementById("editor"));
	expect(selected()).toBe("text");
});

it("does nothing without a selection or an editor", () => {
	document.getSelection().removeAllRanges();
	clearSelectionIn(document.getElementById("editor"));
	select("chat");
	clearSelectionIn(undefined);
	expect(selected()).toBe("text");
});
