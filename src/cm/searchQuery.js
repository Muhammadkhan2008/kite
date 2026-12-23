import { SearchQuery } from "@codemirror/search";

/**
 * What the search bar looks for.
 * @param {string} search
 * @param {{caseSensitive?: boolean, regExp?: boolean, wholeWord?: boolean}} [options]
 * @param {string} [replace]
 * @returns {SearchQuery}
 */
export default function searchQuery(search, options = {}, replace = "") {
	return new SearchQuery({
		search,
		replace,
		caseSensitive: !!options.caseSensitive,
		regexp: !!options.regExp,
		wholeWord: !!options.wholeWord,
		// Otherwise "C:\\new" would have a line break in it.
		literal: !options.regExp,
	});
}

/**
 * Which of the matches is selected, and how many there are.
 * @param {import("@codemirror/state").EditorState} state
 * @param {SearchQuery} query
 * @param {number} limit
 * @returns {{position: number, total: number, limited: boolean}}
 */
export function countMatches(state, query, limit) {
	const cursor = query.getCursor(state.doc);
	const { from } = state.selection.main;
	let position = 0;
	let total = 0;
	for (cursor.next(); !cursor.done; cursor.next()) {
		if (total === limit) return { position, total, limited: true };
		total++;
		if (cursor.value.from <= from) position = total;
	}
	return { position, total, limited: false };
}
