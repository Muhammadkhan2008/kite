// Line Tools: sort, reverse, shuffle, remove duplicates and empty lines.
import { transformLines } from "builtins/editorUtils";
import toast from "components/toast";
import shuffle from "utils/shuffle";

const ID = "kite.tools.lines";
const { compare } = new Intl.Collator(undefined, {
	numeric: true,
	sensitivity: "base",
});
const ACTIONS = {
	sort: ["Sort A→Z", (lines) => lines.sort(compare)],
	"sort-desc": ["Sort Z→A", (lines) => lines.sort(compare).reverse()],
	length: ["Sort by length", (lines) => lines.sort(byLength)],
	reverse: ["Reverse order", (lines) => lines.reverse()],
	unique: ["Remove duplicates", (lines) => [...new Set(lines)]],
	empty: ["Remove empty lines", (lines) => lines.filter((it) => it.trim())],
	trim: ["Trim trailing spaces", (lines) => lines.map((it) => it.trimEnd())],
	shuffle: ["Shuffle", shuffle],
};

if (window.acode) {
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-line-tools",
			description: "Lines: sort, unique, reverse…",
			requiresView: false,
			async exec() {
				const id = await acode.select(
					"Lines",
					Object.entries(ACTIONS).map(([key, [label]]) => [key, label]),
				);
				if (id) change(ACTIONS[id][1]);
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-line-tools"));
}

function change(action) {
	transformLines((lines) => {
		const before = lines.length;
		const result = action(lines);
		if (result.length < before) toast(`${before} → ${result.length} lines`);
		return result;
	});
}

function byLength(a, b) {
	return a.length - b.length;
}
