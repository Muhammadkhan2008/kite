import escapeStringRegexp from "escape-string-regexp";

/** \b knows only English letters. WorkspaceIndex.java has the same rule. */
const LETTER = "[\\p{L}\\p{M}\\p{N}_]";
const STARTS_AS_WORD = new RegExp(`^${LETTER}`, "u");
const ENDS_AS_WORD = new RegExp(`${LETTER}$`, "u");

/**
 * @param {string} search
 * @param {{caseSensitive?: boolean, wholeWord?: boolean, regExp?: boolean}} options
 * @returns {RegExp}
 * @throws {SyntaxError} when the user's own expression is not valid
 */
export default function searchRegex(search, options) {
	const flags = options.caseSensitive ? "gm" : "gim";
	if (options.regExp) {
		return new RegExp(
			options.wholeWord ? `\\b(?:${search})\\b` : search,
			flags,
		);
	}
	const text = escapeStringRegexp(search);
	if (!options.wholeWord) return new RegExp(text, flags);
	// "$price" has no word on its left that could go on.
	const before = STARTS_AS_WORD.test(search) ? `(?<!${LETTER})` : "";
	const after = ENDS_AS_WORD.test(search) ? `(?!${LETTER})` : "";
	return new RegExp(`${before}${text}${after}`, `${flags}u`);
}
