/** Texts, signs and everything else (numbers, true, null), without spaces. */
const TOKENS = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g;

/**
 * Lays JSON out again. Every number, text and name stays exactly as it is
 * written: JSON.stringify would round big numbers and drop repeated names.
 * @param {string} source
 * @param {{indent?: string, sort?: boolean}} [options] no indent: one line
 * @returns {string}
 * @throws {SyntaxError} when it is not valid JSON
 */
export default function jsonText(source, { indent = "", sort = false } = {}) {
	JSON.parse(source);
	const tokens = source.match(TOKENS);
	let next = 0;
	return write(read(), 0);

	function read() {
		const open = tokens[next++];
		if (open !== "{" && open !== "[") return open;
		const close = open === "{" ? "}" : "]";
		const items = [];
		while (tokens[next] !== close) {
			if (tokens[next] === ",") next++;
			const name = open === "{" ? tokens[next] : null;
			if (name) next += 2;
			items.push({ name, value: read() });
		}
		next++;
		if (sort && open === "{") items.sort(byName);
		return { open, close, items };
	}

	function write(value, depth) {
		if (typeof value === "string") return value;
		const { open, close, items } = value;
		if (!items.length) return open + close;
		const line = indent && `\n${indent.repeat(depth)}`;
		const lines = items.map(
			({ name, value: inner }) =>
				`${line}${indent}${name ? `${name}:${indent && " "}` : ""}${write(inner, depth + 1)}`,
		);
		return `${open}${lines.join(",")}${line}${close}`;
	}
}

function byName(a, b) {
	const [first, second] = [JSON.parse(a.name), JSON.parse(b.name)];
	if (first === second) return 0;
	return first < second ? -1 : 1;
}
