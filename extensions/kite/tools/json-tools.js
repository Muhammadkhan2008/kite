// JSON Tools: pretty-print, minify, validate and sort keys of the selection or file.
import {
	activeView,
	selectionOrDocument,
	transformSelection,
} from "builtins/editorUtils";
import toast from "components/toast";
import jsonText from "utils/jsonText";

const ID = "kite.tools.json";
const COMMANDS = [
	["kite-json-pretty", "JSON: Pretty print", { indent: "  " }],
	["kite-json-minify", "JSON: Minify", {}],
	["kite-json-sort", "JSON: Sort keys", { indent: "  ", sort: true }],
];

if (window.acode) {
	acode.setPluginInit(ID, () => {
		for (const [name, description, layout] of COMMANDS) {
			acode.addCommand({
				name,
				description,
				requiresView: false,
				exec: () =>
					transformSelection((text) => jsonText(checked(text), layout)),
			});
		}
		acode.addCommand({
			name: "kite-json-validate",
			description: "JSON: Validate",
			requiresView: false,
			exec: validate,
		});
	});
	acode.setPluginUnmount(ID, () => {
		for (const [name] of COMMANDS) acode.removeCommand(name);
		acode.removeCommand("kite-json-validate");
	});
}

function validate() {
	const view = activeView();
	if (!view) return;
	try {
		checked(selectionOrDocument(view).text);
		toast("Valid JSON ✓");
	} catch (error) {
		toast(error.message);
	}
}

/** The same text, or an error that says in which line it is not JSON. */
function checked(text) {
	try {
		JSON.parse(text);
		return text;
	} catch ({ message }) {
		const at = /position (\d+)/.exec(message);
		const reason = message.replace(/ (?:in JSON )?at position \d+.*/s, "");
		const line = at && text.slice(0, Number(at[1])).split("\n").length;
		throw new Error(`Invalid JSON: ${reason}${line ? ` (line ${line})` : ""}`);
	}
}
