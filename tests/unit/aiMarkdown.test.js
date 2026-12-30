import renderMarkdown, { firstCodeBlock } from "ai/markdown";
import { describe, expect, it } from "vitest";

describe("ai markdown", () => {
	it("splits text and fenced code", () => {
		const parts = renderMarkdown("Hi **there**\n```js\nconst a = 1;\n```\nbye");
		expect(parts.map((part) => part.type)).toEqual(["html", "code", "html"]);
		expect(parts[0].html).toContain("<strong>there</strong>");
		expect(parts[1]).toEqual({
			type: "code",
			lang: "js",
			code: "const a = 1;\n",
		});
	});

	it("knows the file that a code block names", () => {
		const nameOf = (fence) =>
			renderMarkdown(`\`\`\`${fence}\nx\n\`\`\``)[0].file;
		expect(nameOf("js src/app.js")).toBe("src/app.js");
		expect(nameOf("js:src/app.js")).toBe("src/app.js");
		expect(nameOf('tsx title="app/(shop)/page.tsx"')).toBe(
			"app/(shop)/page.tsx",
		);
		expect(nameOf("sh")).toBeUndefined();
		expect(nameOf("js {1,3}")).toBeUndefined();
	});

	it("escapes HTML from the model", () => {
		const [part] = renderMarkdown('<img src=x onerror="alert(1)">');
		expect(part.html).not.toContain("<img");
		expect(part.html).toContain("&lt;img");
	});

	it("makes addresses links, however the model writes them", () => {
		const html = (text) => renderMarkdown(text)[0].html;
		const link = (url, shown = url) => `<a href="${url}">${shown}</a>`;
		const at = "http://localhost:3000";
		expect(html(`Open ${at}.`)).toBe(`Open ${link(at)}.`);
		expect(html(`**${at}/a_b_c**`)).toBe(
			`<strong>${link(`${at}/a_b_c`)}</strong>`,
		);
		expect(html(`See [the site](${at}/x) now`)).toBe(
			`See ${link(`${at}/x`, "the site")} now`,
		);
		expect(html(`\`${at}\``)).toBe(link(at, `<code>${at}</code>`));
		expect(html(`(${at})`)).toBe(`(${link(at)})`);
		expect(html("https://a.io/x_(y)")).toBe(link("https://a.io/x_(y)"));
		expect(html("## Use `a*b*c`")).toBe(
			"<strong class='md-heading'>Use <code>a*b*c</code></strong>",
		);
	});

	it("lets no address leave its attribute or run code", () => {
		const html = (text) => renderMarkdown(text)[0].html;
		expect(html('http://a.io/"onclick="x')).toContain('href="http://a.io/"');
		expect(html("[x](javascript:alert(1))")).not.toContain("<a");
		expect(html("[<img src=x>](http://a.io/?a&b)")).toBe(
			'<a href="http://a.io/?a&amp;b">&lt;img src=x&gt;</a>',
		);
	});

	it("extracts the first code block or falls back to the text", () => {
		expect(firstCodeBlock("x\n```py\nprint(1)\n```")).toBe("print(1)");
		expect(firstCodeBlock("plain")).toBe("plain");
	});
});
