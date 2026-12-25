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

	it("extracts the first code block or falls back to the text", () => {
		expect(firstCodeBlock("x\n```py\nprint(1)\n```")).toBe("print(1)");
		expect(firstCodeBlock("plain")).toBe("plain");
	});
});
