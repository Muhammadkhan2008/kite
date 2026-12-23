// Encoders: Base64, URL and HTML entity encode/decode for the selection.
import { activeView, transformWord } from "builtins/editorUtils";
import toast from "components/toast";
import { fromBase64, toBase64 } from "utils/base64Text";
import escapeHtml from "utils/escapeHtml";
import unescapeHtml from "utils/unescapeHtml";

const ID = "kite.tools.encoders";
const COMMANDS = [
	["kite-base64-encode", "Encode: Base64", toBase64],
	["kite-base64-decode", "Decode: Base64", fromBase64],
	["kite-url-encode", "Encode: URL component", encodeURIComponent],
	["kite-url-decode", "Decode: URL component", decodeURIComponent],
	["kite-html-encode", "Encode: HTML entities", escapeHtml],
	["kite-html-decode", "Decode: HTML entities", unescapeHtml],
];

if (window.acode) {
	acode.setPluginInit(ID, () => {
		for (const [name, description, transform] of COMMANDS) {
			acode.addCommand({
				name,
				description,
				requiresView: false,
				exec: () => transformSelected(transform),
			});
		}
	});
	acode.setPluginUnmount(ID, () => {
		for (const [name] of COMMANDS) acode.removeCommand(name);
	});
}

function transformSelected(transform) {
	const view = activeView();
	if (view?.state.selection.main.empty) toast("Select the text first");
	else if (view) transformWord(transform);
}
