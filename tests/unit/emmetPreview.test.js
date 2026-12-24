// @vitest-environment happy-dom
import { html } from "@codemirror/lang-html";
import { EditorView } from "@codemirror/view";
import { createEmmetExtensions } from "cm/emmet/extensions";
import { afterEach, expect, it, vi } from "vitest";

let view;
afterEach(() => view.destroy());

function type(text) {
	view = new EditorView({
		parent: document.body,
		extensions: [html(), createEmmetExtensions("html")],
	});
	for (const letter of text) {
		const at = view.state.selection.main.head;
		view.dispatch({
			changes: { from: at, insert: letter },
			selection: { anchor: at + 1 },
			userEvent: "input.type",
		});
	}
	return view.dom.querySelector(".emmet-preview");
}

function tap($target) {
	const events = ["mousedown", "mouseup", "click"].map(
		(name) => new MouseEvent(name, { bubbles: true, cancelable: true }),
	);
	for (const event of events) $target.dispatchEvent(event);
	return events;
}

it("inserts the preview on a tap and keeps the keyboard open", () => {
	const $preview = type("!");
	expect($preview.textContent).toContain("<!DOCTYPE html>");
	const focus = vi.spyOn(view, "focus");
	const [down] = tap($preview.querySelector(".cm-content"));
	expect(down.defaultPrevented).toBe(true);
	expect(focus).toHaveBeenCalled();
	expect(view.state.doc.toString()).toMatch(
		/^<!DOCTYPE html>\n<html lang="en">[^]*<\/html>$/,
	);
	expect(view.dom.querySelector(".emmet-preview")).toBe(null);
	// The next letter belongs in the page, not over "device-width".
	const { empty, head } = view.state.selection.main;
	expect(empty).toBe(true);
	expect(view.state.doc.sliceString(0, head)).toMatch(/<body>\n\s*$/);
});

it("inserts only the abbreviation that was typed", () => {
	tap(type("<p>ul>li*2").querySelector(".cm-line"));
	expect(view.state.doc.toString().replace(/\s+/g, "")).toBe(
		"<p><ul><li></li><li></li></ul>",
	);
});

it("leaves taps next to the preview alone", () => {
	type("ul>li");
	const [down] = tap(view.scrollDOM);
	expect(view.state.doc.toString()).toBe("ul>li");
	expect(down.defaultPrevented).toBe(false);
});
