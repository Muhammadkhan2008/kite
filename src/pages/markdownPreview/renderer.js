import markdownIt from "markdown-it";
import anchor from "markdown-it-anchor";
import { full as markdownItEmoji } from "markdown-it-emoji";
import markdownItFootnote from "markdown-it-footnote";
import MarkdownItGitHubAlerts from "markdown-it-github-alerts";
import markdownItTaskLists from "markdown-it-task-lists";
import escapeHtml from "utils/escapeHtml";
import Url from "utils/Url";

const EXTERNAL_LINK_PATTERN = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const IMAGE_PLACEHOLDER =
	"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
const BLOCK_MATH_PATTERN = /(^|[^\\])\$\$[^]+?\$\$/m;
const INLINE_MATH_PATTERN =
	/(^|[^\\])\$(?!\s)(?:\\.|[^$\\\n])*(?:\\[{^_(]|[{^_])(?:\\.|[^$\\\n])*\$(?!\w)/m;
const BEGIN_END_MATH_PATTERN =
	/\\begin\{(?:equation|align|gather|multline|eqnarray)\*?\}[^]*?\\end\{(?:equation|align|gather|multline|eqnarray)\*?\}/m;

let mathModulesPromise = null;
let mathMarkdownItPromise = null;

/** The name GitHub gives a heading, so that links work in both places. */
function slugify(text) {
	return text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
		.replace(/ /g, "-");
}

export function isExternalLink(target = "") {
	return EXTERNAL_LINK_PATTERN.test(String(target).trim());
}

export function isMarkdownPath(target = "") {
	return /\.(?:md|markdown)$/i.test(target);
}

export function getMarkdownBaseUri(file) {
	if (!file) return "";
	if (file.uri) return file.uri;
	if (file.location && file.filename) {
		return Url.join(file.location, file.filename);
	}
	return file.location || "";
}

/**
 * The file that a link or a picture of the document means.
 * @param {string} target as written in the document
 * @param {string} baseUri of the document
 * @returns {{url: string, hash: string}}
 */
export function resolveMarkdownTarget(target, baseUri) {
	const [, path, hash = ""] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/s.exec(target);
	if (!path) return { url: "", hash };
	const name = decodeName(path);
	if (path.startsWith("/") || !baseUri) return { url: name, hash };

	const isOnPhone = /^(?:file|content):/.test(baseUri);
	return {
		url: (isOnPhone ? Url.join : Url.ofServer).call(
			Url,
			Url.dirname(baseUri),
			name,
		),
		hash,
	};
}

/** @param {string} name as in a link, where "%20" is a space */
function decodeName(name) {
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
}

export function hasMathContent(text = "") {
	return (
		BLOCK_MATH_PATTERN.test(text) ||
		INLINE_MATH_PATTERN.test(text) ||
		BEGIN_END_MATH_PATTERN.test(text)
	);
}

async function getKatexAndTexmathModules() {
	if (!mathModulesPromise) {
		mathModulesPromise = Promise.all([
			import("katex").then(({ default: katex }) => katex),
			import("markdown-it-texmath").then(
				({ default: markdownItTexmath }) => markdownItTexmath,
			),
		]).then(([katex, markdownItTexmath]) => ({
			katex,
			markdownItTexmath,
		}));
		mathModulesPromise = mathModulesPromise.catch((error) => {
			mathModulesPromise = null;
			throw error;
		});
	}

	return mathModulesPromise;
}

function createMarkdownIt({ katex = null, markdownItTexmath = null } = {}) {
	const md = markdownIt({
		html: true,
		linkify: true,
	});

	md.use(MarkdownItGitHubAlerts)
		.use(anchor, { slugify })
		.use(markdownItTaskLists)
		.use(markdownItFootnote);

	if (katex && markdownItTexmath) {
		md.use(markdownItTexmath, {
			engine: katex,
			delimiters: ["dollars", "beg_end"],
			katexOptions: {
				throwOnError: false,
				strict: "ignore",
			},
		});
	}

	md.use(markdownItEmoji);

	md.renderer.rules.image = (tokens, idx, options, env, self) => {
		const token = tokens[idx];
		token.attrSet("loading", "lazy");
		token.attrSet("decoding", "async");
		token.attrSet("alt", self.renderInlineAsText(token.children, options, env));

		const src = token.attrGet("src");
		if (src && !src.startsWith("data:") && !isExternalLink(src)) {
			token.attrSet("data-markdown-src", src);
			token.attrSet("src", IMAGE_PLACEHOLDER);
		}

		return self.renderToken(tokens, idx, options);
	};

	md.renderer.rules.fence = (tokens, idx) => {
		const token = tokens[idx];
		const info = (token.info || "").trim();
		const language = info.split(/\s+/)[0].toLowerCase();
		const escapedCode = md.utils.escapeHtml(token.content || "");

		if (language === "mermaid") {
			return `<div class="mermaid">${escapedCode}</div>`;
		}

		const className = language
			? ` class="language-${escapeHtml(language)}"`
			: "";
		const dataLanguage = ` data-language="${escapeHtml(language)}"`;

		return `<pre><code${className}${dataLanguage}>${escapedCode}</code></pre>`;
	};

	return md;
}

const baseMarkdownIt = createMarkdownIt();

async function getMarkdownIt(text = "") {
	if (!hasMathContent(text)) {
		return baseMarkdownIt;
	}

	if (!mathMarkdownItPromise) {
		mathMarkdownItPromise = getKatexAndTexmathModules()
			.then(({ katex, markdownItTexmath }) =>
				createMarkdownIt({ katex, markdownItTexmath }),
			)
			.catch((error) => {
				mathMarkdownItPromise = null;
				throw error;
			});
	}

	return mathMarkdownItPromise;
}

/**
 * Without formulas, which need a style sheet of their own.
 * @param {string} [text]
 * @returns {string} html
 */
export function renderPlainMarkdown(text = "") {
	return baseMarkdownIt.render(text);
}

/**
 * @param {string} text
 * @returns {Array<{level: number, title: string, id: string}>} the headings
 * without their formatting, and what a link to them is called
 */
export function findHeadings(text) {
	const tokens = baseMarkdownIt.parse(text, {});
	return tokens.flatMap((token, index) => {
		if (token.type !== "heading_open") return [];
		const inside = tokens[index + 1].children;
		return {
			level: Number(token.tag.slice(1)),
			title: inside
				.filter(({ type }) => type !== "image")
				.map(({ content }) => content)
				.join("")
				.trim(),
			id: token.attrGet("id"),
		};
	});
}

/**
 * @param {Element} container
 * @param {string} hash of a link such as "#part-1", without the sign
 * @returns {Element|undefined} what it leads to
 */
export function findTarget(container, hash) {
	const name = decodeName(hash);
	if (!name) return undefined;
	return [...container.querySelectorAll("[id], [name]")].find(
		(element) => element.id === name || element.getAttribute("name") === name,
	);
}

/**
 * @param {string} [text]
 * @returns {Promise<string>} html
 */
export async function renderMarkdown(text = "") {
	return (await getMarkdownIt(text)).render(text);
}
