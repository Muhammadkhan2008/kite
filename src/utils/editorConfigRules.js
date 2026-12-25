import editorConfigGlob from "./editorConfigGlob";

const PAIR = /^([^=:]+?)\s*[=:]\s*(.*)$/;

/**
 * Reads an .editorconfig file.
 * @param {string} text
 * @returns {{isRoot: boolean, sections: {glob: string, rules: Record<string, string>}[]}}
 */
export function parseEditorConfig(text) {
	const sections = [];
	let isRoot = false;
	for (const raw of text.split(/\r\n?|\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith("#") || line.startsWith(";")) continue;
		const glob = /^\[(.+)\]$/.exec(line)?.[1];
		if (glob) {
			sections.push({ glob, rules: {} });
			continue;
		}
		const [, key, value] = PAIR.exec(line) || [];
		if (!key) continue;
		const last = sections.at(-1);
		if (last) last.rules[key.toLowerCase()] = value.toLowerCase();
		else if (key.toLowerCase() === "root") isRoot = /^true$/i.test(value);
	}
	return { isRoot, sections };
}

/** The rules of one file that count for a path below its folder. */
export function rulesFor({ sections }, path) {
	const fitting = sections.filter(({ glob }) =>
		editorConfigGlob(glob).test(path),
	);
	return Object.assign({}, ...fitting.map(({ rules }) => rules));
}

/**
 * What Kite uses of the rules.
 * @param {Record<string, string>} rules
 */
export function toOptions(rules) {
	const { indent_style: style, indent_size: size, tab_width: width } = rules;
	const options = {
		softTab: { tab: false, space: true }[style],
		tabSize: numberOf(size) || numberOf(width),
		lineWidth: numberOf(rules.max_line_length),
		trimsLines: { true: true, false: false }[rules.trim_trailing_whitespace],
		endsWithBreak: { true: true, false: false }[rules.insert_final_newline],
	};
	return Object.fromEntries(
		Object.entries(options).filter(([, value]) => value !== undefined),
	);
}

function numberOf(value) {
	const number = Number.parseInt(value, 10);
	return number > 0 ? number : undefined;
}
