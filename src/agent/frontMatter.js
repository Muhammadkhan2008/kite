const HEAD = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Splits a Markdown file into the settings at its top and the text.
 * @param {string} text
 * @returns {{head: string, body: string, field: (name: string) => string}}
 */
export default function frontMatter(text) {
	const head = HEAD.exec(text)?.[1] || "";
	return { head, body: text.replace(HEAD, "").trim(), field };

	function field(name) {
		const line = new RegExp(`^${name}:[ \\t]*(.*)$`, "m").exec(head)?.[1];
		return (line || "").trim().replace(/^(["'])(.*)\1$/, "$2");
	}
}
