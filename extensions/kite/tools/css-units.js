// CSS Unit Converter: converts px values to rem and back in the selection.
import { transformSelection } from "builtins/editorUtils";
import toast from "components/toast";

const ID = "kite.tools.cssunits";
const KEY = "kite.cssunits.base";
/** A size, but not the end of a name like .mt-10px. */
const size = (unit) =>
	new RegExp(`(?<![\\w.#-])(?<![\\w]-)(-?\\d*\\.?\\d+)${unit}\\b`, "g");
const COMMANDS = {
	"kite-px-to-rem": [
		"Convert px to rem",
		(text) => convert(text, "px", "rem", 1 / base()),
	],
	"kite-rem-to-px": [
		"Convert rem to px",
		(text) => convert(text, "rem", "px", base()),
	],
};

if (window.acode) {
	acode.setPluginInit(ID, () => {
		for (const [name, [description, change]] of Object.entries(COMMANDS)) {
			acode.addCommand({
				name,
				description,
				requiresView: false,
				exec: () => transformSelection(change),
			});
		}
		acode.addCommand({
			name: "kite-css-base-size",
			description: "Set rem base size",
			requiresView: false,
			exec: askBase,
		});
	});
	acode.setPluginUnmount(ID, () => {
		for (const name of Object.keys(COMMANDS)) acode.removeCommand(name);
		acode.removeCommand("kite-css-base-size");
	});
}

function convert(text, from, to, factor) {
	const result = text.replace(size(from), (_, number) => {
		const value = Number.parseFloat((Number(number) * factor).toFixed(4));
		return `${value}${to}`;
	});
	if (result === text) toast("No values to convert");
	return result;
}

function base() {
	return Number(localStorage.getItem(KEY)) || 16;
}

async function askBase() {
	const value = await acode.prompt(
		"Root font size in px",
		String(base()),
		"number",
	);
	if (Number(value) > 0) localStorage.setItem(KEY, String(Number(value)));
}
