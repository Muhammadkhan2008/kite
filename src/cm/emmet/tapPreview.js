import { nextSnippetField } from "@codemirror/autocomplete";
import { EditorView, ViewPlugin } from "@codemirror/view";
import { expandAbbreviation } from "@emmetio/codemirror6-plugin";

/**
 * A tap on Emmet's preview inserts it. The preview is an editor of its own:
 * a tap took the focus away from the text and did nothing else.
 */
const tapPreview = ViewPlugin.fromClass(
	class {
		constructor(view) {
			this.dom = view.dom;
			this.keepFocus = (event) => {
				if (!isPreview(event)) return;
				event.preventDefault();
				event.stopPropagation();
			};
			this.insert = (event) => {
				if (!isPreview(event)) return;
				this.keepFocus(event);
				if (expandAbbreviation(view)) toFirstGap(view);
				view.focus();
			};
			this.dom.addEventListener("mousedown", this.keepFocus, true);
			this.dom.addEventListener("click", this.insert, true);
		}

		destroy() {
			this.dom.removeEventListener("mousedown", this.keepFocus, true);
			this.dom.removeEventListener("click", this.insert, true);
		}
	},
);

const hint = EditorView.baseTheme({
	".emmet-preview:not(.emmet-preview_error)::after": {
		content: '"Tap to insert"',
		display: "block",
		padding: "6px 8px",
		borderTop: "1px solid var(--border-color)",
		fontSize: "12px",
		fontWeight: "600",
		color: "var(--active-color)",
	},
});

export default [tapPreview, hint];

/** Past what is filled in already, "device-width" for one, to where text is missing. */
function toFirstGap(view) {
	while (!view.state.selection.main.empty) {
		if (!nextSnippetField(view)) return;
	}
}

function isPreview({ target }) {
	return !!target.closest?.(".emmet-preview:not(.emmet-preview_error)");
}
