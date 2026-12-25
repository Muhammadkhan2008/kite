const PART =
	/\\(.)|(\/\*\*\/)|(\*\*)|(\*)|(\?)|\[(!?)([^\]/]+)\]|\{(-?\d+)\.\.(-?\d+)\}|([{},])|([^\\])/gs;
/** More numbers than that are not counted, any number fits. */
const MOST_NUMBERS = 1000;

/**
 * The patterns of .editorconfig. They differ from those of a shell: `**` also
 * works inside of a name, and braces with one word are only signs.
 * @param {string} glob
 * @returns {RegExp} for the path below the folder of the .editorconfig file
 */
export default function editorConfigGlob(glob) {
	const braces = bracesOf(glob);
	const source = glob
		.replace(/^\//, "")
		.replace(PART, (all, escaped, ...groups) => {
			const [folders, any, name, one, not, letters, from, to, sign] = groups;
			const at = groups.at(-2) + (glob.startsWith("/") ? 1 : 0);
			if (escaped) return literal(escaped);
			if (folders) return "/(?:.*/)?";
			if (any) return ".*";
			if (name) return "[^/]*";
			if (one) return "[^/]";
			if (letters)
				return `[${not && "^"}${letters.replace(/[\\[^]/g, "\\$&")}]`;
			if (from) return numbers(Number(from), Number(to));
			if (sign) return braces.get(at) || literal(sign);
			return literal(all);
		});
	const isPath = glob.includes("/");
	return new RegExp(`^${isPath ? "" : "(?:.*/)?"}${source}$`, "s");
}

/** Where a brace or comma stands that means a choice, and what it becomes. */
function bracesOf(glob) {
	const found = new Map();
	const open = [];
	for (const { index, 0: sign } of glob.matchAll(/\\.|[{},]/gs)) {
		if (sign === "{") open.push({ index, commas: [] });
		else if (sign === ",") open.at(-1)?.commas.push(index);
		else if (sign === "}" && open.length) {
			const { index: start, commas } = open.pop();
			if (!commas.length) continue;
			found.set(start, "(?:").set(index, ")");
			for (const comma of commas) found.set(comma, "|");
		}
	}
	return found;
}

function numbers(from, to) {
	const [least, most] = from < to ? [from, to] : [to, from];
	if (most - least > MOST_NUMBERS) return "-?\\d+";
	const all = Array.from({ length: most - least + 1 }, (_, at) => least + at);
	return `(?:${all.join("|")})`;
}

function literal(text) {
	return text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
}
