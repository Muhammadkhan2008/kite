import { completionStatus } from "@codemirror/autocomplete";
import type { EditorState, Extension } from "@codemirror/state";
import {
	type EditorView,
	type PluginValue,
	ViewPlugin,
	type ViewUpdate,
} from "@codemirror/view";
import appSettings from "lib/settings";
import ghostText, { ghostField, showGhost } from "./ghostText";

/** Typing has to stop this long; every request costs the user something. */
const PAUSE = 600;
/** Text after the cursor that a suggestion can be put in front of. */
const CLOSERS = /^[\s)\]}>"'`;,:]*$/;

class AiTab implements PluginValue {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private controller: AbortController | null = null;
	/** The list of completions was open when it was time to ask. */
	private waitsForList = false;

	constructor(private readonly view: EditorView) {}

	update(update: ViewUpdate): void {
		if (update.docChanged || update.selectionSet) {
			this.cancel();
			if (isTyped(update) && !update.state.field(ghostField)) this.plan();
			return;
		}
		if (this.waitsForList && !completionStatus(update.state)) this.plan();
	}

	destroy(): void {
		this.cancel();
	}

	/**
	 * Asks for a suggestion at the cursor.
	 * @param asked the user asked for it, so say why there is none
	 */
	async suggest(asked = false): Promise<void> {
		this.cancel();
		const { state } = this.view;
		if (!fits(state)) return;
		const controller = new AbortController();
		this.controller = controller;
		const { default: complete } = await import("ai/tabComplete");
		const pos = state.selection.main.head;
		const text = await complete({
			before: state.sliceDoc(0, pos),
			after: state.sliceDoc(pos),
			signal: controller.signal,
			asked,
		});
		if (!text || controller.signal.aborted) return;
		this.controller = null;
		this.view.dispatch({ effects: showGhost.of({ pos, text }) });
	}

	private plan(): void {
		this.waitsForList = false;
		if (!appSettings.value.ai?.tabComplete) return;
		this.timer = setTimeout(() => {
			if (completionStatus(this.view.state)) this.waitsForList = true;
			else if (this.view.hasFocus) void this.suggest();
		}, PAUSE);
	}

	private cancel(): void {
		clearTimeout(this.timer);
		this.waitsForList = false;
		this.controller?.abort();
		this.controller = null;
	}
}

const plugin = ViewPlugin.fromClass(AiTab);

/** Suggestions of the AI while typing, taken with Tab or a tap. */
export default function aiTab(): Extension {
	return [ghostText(), plugin];
}

/** Asks for a suggestion now, also when they are switched off. */
export function suggestHere(view: EditorView): void {
	void view.plugin(plugin)?.suggest(true);
}

function isTyped(update: ViewUpdate): boolean {
	return (
		update.docChanged &&
		update.transactions.some((transaction) => transaction.isUserEvent("input"))
	);
}

function fits(state: EditorState): boolean {
	const { main, ranges } = state.selection;
	if (state.readOnly || !main.empty || ranges.length > 1) return false;
	const { to } = state.doc.lineAt(main.head);
	return CLOSERS.test(state.sliceDoc(main.head, to));
}
