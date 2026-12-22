import type { CanvasWidgetSpec } from "@acode.app/canvas-view";
import type { Extension, Transaction } from "@codemirror/state";
import { Prec, StateEffect, StateField } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	keymap,
	WidgetType,
} from "@codemirror/view";
import fonts from "lib/fonts";
import appSettings from "lib/settings";

/** Text the AI suggests at the cursor. It is not part of the file yet. */
export interface Ghost {
	pos: number;
	text: string;
}

const FAINT = 0.55;

export const showGhost = StateEffect.define<Ghost | null>();

export const ghostField = StateField.define<Ghost | null>({
	create: () => null,
	update(ghost, transaction) {
		for (const effect of transaction.effects) {
			if (effect.is(showGhost)) return effect.value;
		}
		if (!ghost) return null;
		if (!transaction.docChanged && !transaction.selection) return ghost;
		return typedInto(ghost, transaction);
	},
	provide: (field) =>
		EditorView.decorations.compute([field, "doc"], (state): DecorationSet => {
			const ghost = state.field(field);
			if (!ghost) return Decoration.none;
			const [first, ...rest] = ghost.text.split("\n");
			const lineEnd = state.doc.lineAt(ghost.pos).to;
			const here = new GhostWidget(first, false, !rest.length);
			const parts = [
				Decoration.widget({ widget: here, side: 1 }).range(ghost.pos),
			];
			if (rest.length) {
				const below = new GhostWidget(rest.join("\n"), true, true);
				parts.push(
					Decoration.widget({ widget: below, side: 1, block: true }).range(
						lineEnd,
					),
				);
			}
			return Decoration.set(parts, true);
		}),
});

/** Puts the suggested text into the file. */
export function acceptGhost(view: EditorView): boolean {
	const ghost = view.state.field(ghostField, false);
	if (!ghost || view.state.readOnly) return false;
	view.dispatch({
		changes: { from: ghost.pos, insert: ghost.text },
		selection: { anchor: ghost.pos + ghost.text.length },
		effects: showGhost.of(null),
		userEvent: "input.complete",
		scrollIntoView: true,
	});
	return true;
}

export function dismissGhost(view: EditorView): boolean {
	if (!view.state.field(ghostField, false)) return false;
	view.dispatch({ effects: showGhost.of(null) });
	return true;
}

export default function ghostText(): Extension {
	return [
		ghostField,
		Prec.highest(
			keymap.of([
				{ key: "Tab", run: acceptGhost },
				{ key: "Escape", run: dismissGhost },
			]),
		),
		theme,
	];
}

class GhostWidget extends WidgetType {
	constructor(
		readonly text: string,
		readonly block: boolean,
		readonly last: boolean,
	) {
		super();
	}

	eq(other: GhostWidget): boolean {
		return (
			other.text === this.text &&
			other.block === this.block &&
			other.last === this.last
		);
	}

	toDOM(view: EditorView): HTMLElement {
		const element = document.createElement(this.block ? "div" : "span");
		element.className = `cm-ai-ghost${this.block ? " cm-ai-ghost-block" : ""}`;
		element.textContent = this.text;
		// In the canvas editor it does not stand inside the text.
		if (this.block) {
			const font = appSettings.value.editorFont || "Roboto Mono";
			element.style.fontFamily = fonts.family(font);
		}
		if (this.last) {
			const hint = document.createElement("span");
			hint.className = "cm-ai-ghost-hint";
			hint.textContent = "Tab";
			element.append(hint);
		}
		element.setAttribute("aria-label", `AI suggestion: ${this.text}`);
		// The editor must keep the focus, or the keyboard closes.
		element.addEventListener("mousedown", (event) => event.preventDefault());
		element.addEventListener("click", (event) => {
			event.stopPropagation();
			acceptGhost(view);
		});
		return element;
	}

	/** The canvas editor draws the first line itself. */
	toCanvas(view: EditorView): CanvasWidgetSpec {
		const color = getComputedStyle(view.dom).color;
		return {
			text: `${this.text}${this.last ? "  ⇥" : ""}`,
			style: {
				color: color.replace(/^rgb\((.*)\)$/, `rgba($1, ${FAINT})`),
				italic: true,
			},
		};
	}

	ignoreEvent(): boolean {
		return true;
	}
}

/** Typing what was suggested keeps the rest of it; anything else ends it. */
function typedInto(ghost: Ghost, transaction: Transaction): Ghost | null {
	const { main, ranges } = transaction.newSelection;
	if (!main.empty || ranges.length > 1) return null;
	if (!transaction.docChanged) return main.head === ghost.pos ? ghost : null;
	const typed = transaction.newDoc.sliceString(ghost.pos, main.head, "\n");
	const added = transaction.newDoc.length - transaction.startState.doc.length;
	const rest = ghost.text.slice(typed.length);
	return typed &&
		rest &&
		added === typed.length &&
		ghost.text.startsWith(typed) &&
		!transaction.changes.touchesRange(0, ghost.pos - 1)
		? { pos: main.head, text: rest }
		: null;
}

const theme = EditorView.baseTheme({
	".cm-ai-ghost": {
		opacity: String(FAINT),
		fontStyle: "italic",
		whiteSpace: "pre-wrap",
		cursor: "pointer",
	},
	".cm-ai-ghost-block": { padding: "0 2px 0 6px" },
	".cm-ai-ghost-hint": {
		marginLeft: "8px",
		padding: "1px 6px",
		border: "1px solid currentColor",
		borderRadius: "4px",
		fontStyle: "normal",
		fontSize: "0.8em",
		lineHeight: "1",
	},
});
