import escapeHtml from "utils/escapeHtml";

/** Code, [a link](with its address) or an address by itself. */
const PIECE =
	/`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>"'`]+/g;
const ADDRESS = /^https?:\/\/\S+$/;
/** Stands for a piece while the text around it is formatted. */
const MARK = "\uE000";

/**
 * Small, safe Markdown renderer for chat replies: escapes all HTML first, then
 * formats fenced code, inline code, links, bold, italics, headings and lists.
 * Fenced code blocks are returned separately so the UI can add actions.
 * @param {string} text
 * @returns {Array<{type: "html", html: string} | {type: "code", lang: string, code: string, file?: string}>}
 */
export default function renderMarkdown(text) {
	const parts = [];
	const fence = /```([\w+#.-]*)([^\n]*)\n([\s\S]*?)(?:```|$)/g;
	let last = 0;
	let match = fence.exec(text);
	while (match) {
		if (match.index > last) {
			parts.push({ type: "html", html: inline(text.slice(last, match.index)) });
		}
		const [, lang, words, code] = match;
		parts.push({ type: "code", lang, code, file: fileIn(words) });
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

/** The file that a code block names after its language. */
function fileIn(words) {
	const named = /(?:title|file|filename|path)=["']?([^"'\s]+)/.exec(words);
	const [, name] = named || /^[\s:]*([^\s={}"']+)\s*$/.exec(words) || [];
	return /[\w)\]][./]\w/.test(name) ? name : undefined;
}

/** Inline formatting, with Markdown tables turned into phone-sized cards. */
function inline(text) {
	const out = [];
	const lines = text.split("\n");
	let plain = [];
	for (let i = 0; i < lines.length; i++) {
		if (isRow(lines[i]) && isDivider(lines[i + 1])) {
			const header = cells(lines[i]);
			const rows = [];
			i += 2;
			while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]));
			i--;
			if (plain.length) out.push(format(plain.join("\n")));
			plain = [];
			out.push(table(header, rows));
		} else {
			plain.push(lines[i]);
		}
	}
	if (plain.length) out.push(format(plain.join("\n")));
	return out.join("");
}

function isRow(line) {
	return /^\s*\|.*\|\s*$/.test(line || "");
}

function isDivider(line) {
	return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line || "");
}

function cells(line) {
	return line
		.trim()
		.replace(/^\||\|$/g, "")
		.split("|")
		.map((cell) => cell.trim());
}

function table(header, rows) {
	const body = rows
		.map(
			(row) =>
				`<div class='md-card'>${header
					.map(
						(name, index) =>
							`<div><span class='md-key'>${span(name)}</span> ${span(row[index] || "")}</div>`,
					)
					.join("")}</div>`,
		)
		.join("");
	return `<div class='md-table'>${body}</div>`;
}

function span(text) {
	return format(text).replace(/<br>/g, " ");
}

/** The signs in code and in addresses are not formatting. */
function format(text) {
	const pieces = [];
	const marked = text
		.replaceAll(MARK, "")
		.replace(PIECE, (found, code, name, address) => {
			const rest = !code && !name ? /[.,;:!?*_\])}]*$/.exec(found)[0] : "";
			const end = rest.startsWith(")") && found.includes("(") ? 1 : 0;
			const url = found.slice(0, found.length - rest.length + end);
			if (code) pieces.push(codeSpan(code));
			else pieces.push(link(address || url, name || url));
			return `${MARK}${pieces.length - 1}${MARK}${rest.slice(end)}`;
		});
	return formatWords(escapeHtml(marked)).replace(
		/\uE000(\d+)\uE000/g,
		(_mark, index) => pieces[index],
	);
}

function codeSpan(code) {
	const shown = `<code>${escapeHtml(code)}</code>`;
	return ADDRESS.test(code) ? link(code, code, shown) : shown;
}

function link(address, name, shown = escapeHtml(name)) {
	return `<a href="${escapeHtml(address)}">${shown}</a>`;
}

function formatWords(html) {
	return html
		.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
		.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
		.replace(/^#{1,6} (.+)$/gm, "<strong class='md-heading'>$1</strong>")
		.replace(/^\s*[-*] (.+)$/gm, "• $1")
		.replace(/\n/g, "<br>");
}
