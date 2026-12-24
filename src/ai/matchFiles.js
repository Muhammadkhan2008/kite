const NAME = /([^/]+)\/?$/;

/**
 * The best files for what was typed after "@".
 * @param {string[]} paths folders end with "/"
 * @param {string} typed
 * @param {string[]} [open] paths of the files open in the editor
 * @param {number} [most]
 * @returns {string[]}
 */
export default function matchFiles(paths, typed, open = [], most = 8) {
	const query = typed.toLowerCase();
	const known = new Set(paths);
	const first = open.filter((path) => known.has(path));
	return [...new Set([...first, ...paths])]
		.map((path) => ({ path, rank: rankOf(path.toLowerCase(), query) }))
		.filter(({ rank }) => rank < Number.POSITIVE_INFINITY)
		.sort((a, b) => a.rank - b.rank)
		.slice(0, most)
		.map(({ path }) => path);
}

/** Lower is better; the same rank keeps the order of the list. */
function rankOf(path, query) {
	if (!query) return 0;
	if (path === query) return Number.POSITIVE_INFINITY;
	const name = NAME.exec(path)[1];
	if (name.startsWith(query)) return 0;
	if (path.startsWith(query)) return 1;
	if (name.includes(query)) return 2;
	return path.includes(query) ? 3 : Number.POSITIVE_INFINITY;
}
