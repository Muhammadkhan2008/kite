import {
	EditorState,
	type Extension,
	type Range,
	StateField,
	type Text,
	type Transaction,
} from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	WidgetType,
} from "@codemirror/view";
import toast from "components/toast";
import findConflicts, { type Conflict, hasMark } from "./findConflicts";

type Choice = "current" | "incoming" | "both";

/** The canvas editor can keep an old button, so it knows its conflict by id. */
interface Known extends Conflict {
	id: number;
}

let lastId = 0;

const conflictField = StateField.define<Known[]>({
	create: ({ doc }) => withIds(findConflicts(doc)),
	update(found, transaction) {
		if (!transaction.docChanged) return found;
		if (!found.length && !bringsMark(transaction)) return found;
		const ids = new Map(
			found.map(({ from, id }) => [transaction.changes.mapPos(from, 1), id]),
		);
		return withIds(findConflicts(transaction.newDoc), ids);
	},
	provide: (field) =>
		EditorView.decorations.compute([field, EditorState.readOnly], (state) =>
			draw(state, state.field(field)),
		),
});

/** Buttons over every conflict that Git left in a file. */
export default function mergeConflicts(): Extension {
	return [conflictField, theme];
}

function withIds(found: Conflict[], ids = new Map<number, number>()): Known[] {
	return found.map((conflict) => ({
		...conflict,
		id: ids.get(conflict.from) ?? ++lastId,
	}));
}

function draw(state: EditorState, found: Known[]): DecorationSet {
	if (!found.length) return Decoration.none;
	const parts: Range<Decoration>[] = [];
	for (const { id, from, names, current, incoming } of found) {
		if (!state.readOnly) {
			const widget = new Choices(id, names, found.length > 1);
			parts.push(
				Decoration.widget({ widget, side: -1, block: true }).range(from),
			);
		}
		parts.push(...tint(state.doc, current, "cm-conflict-current"));
		parts.push(...tint(state.doc, incoming, "cm-conflict-incoming"));
	}
	return Decoration.set(parts, true);
}

function tint(
	doc: Text,
	{ from, to }: { from: number; to: number },
	name: string,
) {
	const lines: Range<Decoration>[] = [];
	for (let pos = from; pos < to; pos = doc.lineAt(pos).to + 1) {
		lines.push(Decoration.line({ class: name }).range(pos));
	}
	return lines;
}

function choose(view: EditorView, id: number, choice: Choice): void {
	const { state } = view;
	const conflict = state
		.field(conflictField, false)
		?.find((it) => it.id === id);
	if (!conflict || state.readOnly) return;
	const { from, to, current, incoming } = conflict;
	const first = state.doc.slice(current.from, current.to);
	const second = state.doc.slice(incoming.from, incoming.to);
	const insert = {
		current: first,
		incoming: second,
		both: first.append(second),
	}[choice];
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: from },
		userEvent: "input.conflict",
	});
	if (view.state.field(conflictField).length) return;
	toast("No conflict left here. Save the file, then mark it as resolved.");
}

function showNext(view: EditorView, id: number): void {
	const found = view.state.field(conflictField, false) || [];
	const next = found[found.findIndex((it) => it.id === id) + 1] || found[0];
	if (!next) return;
	view.dispatch({
		selection: { anchor: next.from },
		effects: EditorView.scrollIntoView(next.from, { y: "center" }),
	});
}

class Choices extends WidgetType {
	constructor(
		readonly id: number,
		readonly names: Conflict["names"],
		readonly hasNext: boolean,
	) {
		super();
	}

	eq({ id, names, hasNext }: Choices): boolean {
		return (
			id === this.id &&
			hasNext === this.hasNext &&
			names.current === this.names.current &&
			names.incoming === this.names.incoming
		);
	}

	toDOM(view: EditorView): HTMLElement {
		const { id, names, hasNext } = this;
		const bar = document.createElement("div");
		bar.className = "cm-conflict-bar";
		const add = (text: string, title: string, run: () => void) => {
			const button = document.createElement("button");
			button.type = "button";
			button.textContent = text;
			button.title = title;
			button.setAttribute("aria-label", title);
			button.onclick = (event) => {
				event.stopPropagation();
				run();
			};
			bar.append(button);
			return button;
		};
		add("Current", `Keep current: ${names.current}`, () =>
			choose(view, id, "current"),
		).className = "current";
		add("Incoming", `Take incoming: ${names.incoming}`, () =>
			choose(view, id, "incoming"),
		).className = "incoming";
		add("Both", "Keep both", () => choose(view, id, "both"));
		if (hasNext) add("Next ↓", "Next conflict", () => showNext(view, id));
		// The editor must keep the focus, or the keyboard closes.
		bar.onmousedown = (event) => event.preventDefault();
		return bar;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

function bringsMark({ changes, newDoc }: Transaction): boolean {
	let isFound = false;
	changes.iterChangedRanges((_fromA, _toA, from, to) => {
		isFound ||= hasMark(newDoc, from, to);
	});
	return isFound;
}

const theme = EditorView.baseTheme({
	".cm-conflict-current": { backgroundColor: "rgba(40, 200, 120, 0.15)" },
	".cm-conflict-incoming": { backgroundColor: "rgba(60, 140, 255, 0.18)" },
	".cm-conflict-bar": {
		position: "sticky",
		left: "0",
		width: "fit-content",
		padding: "4px 0 4px 6px",
		whiteSpace: "nowrap",
	},
	".cm-conflict-bar button": {
		minHeight: "34px",
		marginRight: "6px",
		padding: "0 11px",
		border: "1px solid rgba(128, 128, 128, 0.6)",
		borderRadius: "8px",
		background: "transparent",
		color: "inherit",
		fontFamily: "system-ui, sans-serif",
		fontSize: "13px",
	},
	".cm-conflict-bar button.current": {
		borderColor: "rgb(40, 200, 120)",
		backgroundColor: "rgba(40, 200, 120, 0.15)",
	},
	".cm-conflict-bar button.incoming": {
		borderColor: "rgb(60, 140, 255)",
		backgroundColor: "rgba(60, 140, 255, 0.18)",
	},
});
