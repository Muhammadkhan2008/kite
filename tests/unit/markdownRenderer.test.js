import { describe, expect, it } from "vitest";
import {
	isMarkdownPath,
	renderMarkdown,
	resolveMarkdownTarget,
} from "../../src/pages/markdownPreview/renderer";

const HOME = "file:///sdcard/C# notes";

/** The file that the preview reads for the link or picture of a document. */
async function linked(markdown, attribute, uri = `${HOME}/README.md`) {
	const html = await renderMarkdown(markdown);
	const [, target] = html.match(new RegExp(` ${attribute}="([^"]*)"`));
	return resolveMarkdownTarget(target, uri);
}

describe("pictures and links to files next to the document", () => {
	it.each([
		["![](img/logo.png)", "img/logo.png"],
		["![](../logo.png?raw=true)", "../logo.png"],
		["![](my%20logo.png)", "my logo.png"],
		["![](<my logo.png>)", "my logo.png"],
		["![](تصویر.png)", "تصویر.png"],
	])("%s is found by its name on disk", async (markdown, name) => {
		const { url } = await linked(markdown, "data-markdown-src");
		expect(url).toBe(
			name.startsWith("..") ? "file:///sdcard/logo.png" : `${HOME}/${name}`,
		);
	});

	it("open at the part that is named, in folders with a # too", async () => {
		expect(await linked("[a](پہلا%20باب.md#part-1)", "href")).toEqual({
			url: `${HOME}/پہلا باب.md`,
			hash: "part-1",
		});
		expect(await linked("[a](C%23.md)", "href")).toEqual({
			url: `${HOME}/C#.md`,
			hash: "",
		});
		expect(await linked("[a](#part-1)", "href")).toEqual({
			url: "",
			hash: "part-1",
		});
	});

	it("keep signs that would change an address on a server", async () => {
		const { url } = await linked("[a](50%25.md)", "href", "sftp://host/a.md");
		expect(url).toBe("sftp://host/50%25.md");
	});

	it("keep a percent sign that encodes nothing", () => {
		const { url } = resolveMarkdownTarget("100%.md", `${HOME}/README.md`);
		expect(url).toBe(`${HOME}/100%.md`);
	});
});

it("keeps the text that describes a picture", async () => {
	expect(await renderMarkdown("![The **new** logo](logo.png)")).toContain(
		'alt="The new logo"',
	);
});

it("knows the endings of Markdown files", () => {
	expect(isMarkdownPath("notes.md")).toBe(true);
	expect(isMarkdownPath("NOTES.MARKDOWN")).toBe(true);
	expect(isMarkdownPath("notes.mdx")).toBe(false);
	expect(isMarkdownPath(undefined)).toBe(false);
});
