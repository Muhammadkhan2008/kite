/**
 * Turns HTML into text an agent can read: headings, paragraphs, list items,
 * code blocks and links kept; scripts, styles and page chrome dropped.
 * @param {string} html
 * @param {string} baseUrl for resolving relative links
 */
export function htmlToText(html, baseUrl) {
	const doc = new DOMParser().parseFromString(html, "text/html");
	for (const node of doc.querySelectorAll(
		"script, style, noscript, svg, iframe, template, nav, footer, form, [aria-hidden=true]",
	)) {
		node.remove();
	}
	const root = doc.querySelector("main, article, [role=main]") || doc.body;
	const title = doc.title?.trim();
	const text = walk(root, baseUrl)
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return title ? `# ${title}\n\n${text}` : text;
}

/**
 * Reads DuckDuckGo's HTML results page.
 * @returns {{title: string, url: string, snippet: string}[]}
 */
/**
 * Tells a real empty results page apart from a page Kite does not know
 * (a captcha, an error page or a changed layout).
 * @param {string} html DuckDuckGo's HTML results page
 * @returns {{state: "results"|"empty"|"unknown", results: {title: string, url: string, snippet: string}[]}}
 */
export function readSearchPage(html) {
	const results = parseSearchResults(html);
	if (results.length) return { state: "results", results };
	const doc = new DOMParser().parseFromString(html, "text/html");
	const empty = doc.querySelector(".no-results, .result--no-result");
	return { state: empty ? "empty" : "unknown", results };
}

export function parseSearchResults(html) {
	const doc = new DOMParser().parseFromString(html, "text/html");
	const results = [];
	for (const result of doc.querySelectorAll(".result, .web-result")) {
		if (result.classList.contains("result--ad")) continue;
		const link = result.querySelector("a.result__a, a.result-link");
		if (!link) continue;
		const url = realUrl(link.getAttribute("href") || "");
		if (!url || /duckduckgo\.com\/y\.js/.test(url)) continue;
		results.push({
			title: clean(link.textContent),
			url,
			snippet: clean(
				result.querySelector(".result__snippet, .result-snippet")?.textContent,
			),
		});
	}
	return results;
}

const BLOCK =
	/^(P|DIV|SECTION|ARTICLE|MAIN|HEADER|ASIDE|UL|OL|TABLE|TR|BLOCKQUOTE|DL|DT|DD|FIGURE|BR|HR)$/;

function walk(node, baseUrl) {
	let out = "";
	for (const child of node?.childNodes || []) {
		if (child.nodeType === 3) {
			out += child.textContent.replace(/\s+/g, " ");
			continue;
		}
		if (child.nodeType !== 1) continue;
		const tagName = child.tagName;
		if (/^H[1-6]$/.test(tagName)) {
			out += `\n\n${"#".repeat(Number(tagName[1]))} ${clean(child.textContent)}\n\n`;
		} else if (tagName === "PRE") {
			out += `\n\n\`\`\`\n${child.textContent.replace(/\n+$/, "")}\n\`\`\`\n\n`;
		} else if (tagName === "CODE") {
			out += `\`${child.textContent}\``;
		} else if (tagName === "LI") {
			out += `\n- ${walk(child, baseUrl).trim()}`;
		} else if (tagName === "A") {
			const label = clean(walk(child, baseUrl));
			const href = absolute(child.getAttribute("href"), baseUrl);
			out +=
				href && label && !href.startsWith("javascript:")
					? `[${label}](${href})`
					: label;
		} else if (tagName === "TD" || tagName === "TH") {
			out += ` | ${clean(walk(child, baseUrl))}`;
		} else if (tagName === "IMG") {
			const alt = child.getAttribute("alt");
			if (alt) out += `[image: ${alt}]`;
		} else if (BLOCK.test(tagName)) {
			out += `\n${walk(child, baseUrl)}\n`;
		} else {
			out += walk(child, baseUrl);
		}
	}
	return out;
}

/** DuckDuckGo wraps links as //duckduckgo.com/l/?uddg=<target>. */
function realUrl(href) {
	try {
		const url = new URL(href, "https://duckduckgo.com");
		const target = url.searchParams.get("uddg");
		return target || (url.hostname.endsWith("duckduckgo.com") ? "" : url.href);
	} catch {
		return "";
	}
}

function absolute(href, baseUrl) {
	if (!href || href.startsWith("#")) return "";
	try {
		return new URL(href, baseUrl).href;
	} catch {
		return "";
	}
}

function clean(text) {
	return String(text || "")
		.replace(/\s+/g, " ")
		.trim();
}
