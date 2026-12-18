/**
 * Small, safe Markdown renderer for chat replies: escapes all HTML first, then
 * formats fenced code, inline code, bold, italics, headings and lists.
 * Fenced code blocks are returned separately so the UI can add actions.
 * @param {string} text
 * @returns {Array<{type: "html", html: string} | {type: "code", lang: string, code: string}>}
 */
export default function renderMarkdown(text) {
	const parts = [];
	const fence = /```([\w+#.-]*)[^\n]*\n([\s\S]*?)(?:```|$)/g;
	let last = 0;
	let match = fence.exec(text);
	while (match) {
		if (match.index > last) {
			parts.push({ type: "html", html: inline(text.slice(last, match.index)) });
		}
		parts.push({ type: "code", lang: match[1] || "", code: match[2] });
		last = fence.lastIndex;
		match = fence.exec(text);
	}
	if (last < text.length) {
		parts.push({ type: "html", html: inline(text.slice(last)) });
	}
	return parts;
}

/** Extracts the first fenced code block, or the whole reply if none. */
export function firstCodeBlock(text) {
	const match = /```[\w+#.-]*[^\n]*\n([\s\S]*?)```/.exec(text);
	return (match ? match[1] : text).replace(/\n$/, "");
}

function inline(text) {
	return escapeHtml(text)
		.replace(/`([^`\n]+)`/g, "<code>$1</code>")
		.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
		.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
		.replace(/^#{1,6} (.+)$/gm, "<strong class='md-heading'>$1</strong>")
		.replace(/^\s*[-*] (.+)$/gm, "• $1")
		.replace(/\n/g, "<br>");
}

function escapeHtml(text) {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}
