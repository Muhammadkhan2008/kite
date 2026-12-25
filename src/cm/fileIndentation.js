import appSettings from "lib/settings";
import detectIndent from "utils/detectIndent";

/** Make reads nothing but tabs, and Go is always written with them. */
const TAB_FILES = /^((gnu)?makefile(\..*)?|go\.(mod|work)|.*\.(go|mk))$/i;
/** @type {WeakMap<import("@codemirror/state").Text, object|null>} */
const known = new WeakMap();

/**
 * What the Tab key writes in a file: what the project's .editorconfig says,
 * else what the file already uses, else what the settings say.
 * @param {import("lib/editorFile").default} [file]
 * @returns {{softTab: boolean, tabSize: number}}
 */
export default function fileIndentation(file) {
	const { softTab = true, tabSize, detectIndentation } = appSettings.value;
	const own = file && detectIndentation !== false ? ownIndentation(file) : {};
	return {
		softTab: own.softTab ?? softTab,
		tabSize: own.tabSize ?? Math.max(1, Number(tabSize) || 2),
	};
}

function ownIndentation({ session, filename, editorConfig }) {
	const doc = session?.doc;
	if (doc && !known.has(doc)) known.set(doc, detectIndent(doc.iterLines()));
	const kind = TAB_FILES.test(filename) ? { softTab: false } : {};
	const { softTab, tabSize } = editorConfig || {};
	const seen = known.get(doc) || kind;
	return {
		softTab: softTab ?? seen.softTab,
		// Two spaces in the file say nothing about the width of its tabs.
		tabSize: tabSize ?? (softTab === false ? undefined : seen.tabSize),
	};
}
