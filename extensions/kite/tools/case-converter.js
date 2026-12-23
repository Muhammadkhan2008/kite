// Case Converter: camelCase, snake_case, kebab-case, PascalCase, Title Case and more.
import { transformWord } from "builtins/editorUtils";
import letterCase from "utils/letterCase";

const ID = "kite.tools.case";
const CASES = [
	["camel", "camelCase"],
	["pascal", "PascalCase"],
	["snake", "snake_case"],
	["constant", "CONSTANT_CASE"],
	["kebab", "kebab-case"],
	["title", "Title Case"],
	["upper", "UPPER CASE"],
	["lower", "lower case"],
];

if (window.acode) {
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-change-case",
			description: "Change case…",
			requiresView: false,
			async exec() {
				const id = await acode.select("Change case", CASES);
				if (id) transformWord(letterCase[id]);
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-change-case"));
}
