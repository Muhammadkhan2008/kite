import appSettings from "lib/settings";
import detectIndent from "utils/detectIndent";

/** Make reads nothing but tabs, and Go is always written with them. */
const TAB_FILES = /^((gnu)?makefile(\..*)?|go\.(mod|work)|.*\.(go|mk))$/i;
/** @type {WeakMap<import("@codemirror/state").Text, object|null>} */
const known = new WeakMap();

/**
 * What the Tab key writes in a file: what the file already uses, or what the
 * settings say.
 * @param {import("lib/editorFile").default} [file]
 * @returns {{softTab: boolean, tabSize: number}}
 */
export default function fileIndentation(file) {
	const { softTab = true, tabSize, detectIndentation } = appSettings.value;
	return {
		softTab,
		tabSize: Math.max(1, Number(tabSize) || 2),
		...(file && detectIndentation !== false && ownIndentation(file)),
	};
}

function ownIndentation({ session, filename }) {
	const doc = session?.doc;
	if (!doc) return null;
	if (!known.has(doc)) known.set(doc, detectIndent(doc.iterLines()));
	const isTabFile = TAB_FILES.test(filename);
	return known.get(doc) || (isTabFile ? { softTab: false } : null);
}
