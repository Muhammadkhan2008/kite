/**
 * Puts tags first in a page's head. They never go in front of the DOCTYPE:
 * that would switch the page to quirks mode and change its layout. Everything
 * stays on the line it is on, so line numbers in errors are the file's.
 * @param {string} html
 * @param {string} tags
 * @returns {string}
 */
export default function intoHead(html, tags) {
	const head = /<head(\s[^>]*)?>/i.exec(html);
	if (head) return insert(html, head, tags);
	const start = /<html(\s[^>]*)?>/i.exec(html) || /<!doctype[^>]*>/i.exec(html);
	const all = `<head>${tags}</head>`;
	return start ? insert(html, start, all) : all + html;
}

function insert(html, { index, 0: found }, text) {
	const at = index + found.length;
	return html.slice(0, at) + text + html.slice(at);
}
