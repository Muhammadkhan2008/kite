// @vitest-environment happy-dom
import { EditorState } from "@codemirror/state";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
const answers = vi.hoisted(() => ({ select: null, prompt: null }));
vi.mock("components/toast", () => ({ default: toast }));
vi.mock("dialogs/select", () => ({ default: async () => answers.select }));
vi.mock("dialogs/prompt", () => ({ default: async () => answers.prompt }));
vi.mock("dialogs/color", () => ({ default: vi.fn() }));
vi.mock("lib/editorFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({
	default: vi.fn(),
	projectPathInTerminal: vi.fn(),
}));

const encoders = await import("builtins/extensions/encoders");
const text = await import("builtins/extensions/text");
const navigation = await import("builtins/extensions/navigation");
const terminal = await import("builtins/extensions/terminalTools");
const { default: openFile } = await import("lib/openFile");
const { default: runInTerminal } = await import("builtins/terminalRunner");

const commands = new Map();
const add = (command) => commands.set(command.name, command);
for (const extension of [
	...Object.values(encoders),
	...Object.values(text),
	...Object.values(navigation),
	...Object.values(terminal),
]) {
	extension.activate({ addCommand: add, addCommands: (all) => all.map(add) });
}

let view;

/** Runs a command on a text; « and », or |, mark the selection in it. */
async function run(name, marked, extensions = []) {
	const anchor = marked.search(/[«|]/);
	const doc = marked.replace(/[«»|]/g, "");
	const end = marked.indexOf("»");
	view = {
		state: EditorState.create({
			doc,
			selection: {
				anchor: Math.max(0, anchor),
				head: Math.max(0, end < 0 ? anchor : end - 1),
			},
			extensions,
		}),
		dispatch(spec) {
			this.state = this.state.update(spec).state;
		},
		focus() {},
	};
	editorManager.editor = view;
	await commands.get(name).exec();
	return view.state.doc.toString();
}

const selected = () => {
	const { from, to } = view.state.selection.main;
	return view.state.sliceDoc(from, to);
};

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	const file = { type: "editor", uri: "file:///p/a.md", filename: "a.md" };
	vi.stubGlobal("editorManager", {
		activeFile: file,
		files: [file],
		on: vi.fn(),
		off: vi.fn(),
	});
});

describe("JSON", () => {
	const source =
		'{"id":12345678901234567890,"price":1.0,"big":1e400,"b":"\\u0041 \\"x\\"","a":[],"a":{"z":null,"y":[true,{}]}}';

	it("formats without touching numbers, texts or repeated names", async () => {
		expect(await run("json-format", source)).toBe(
			`{
  "id": 12345678901234567890,
  "price": 1.0,
  "big": 1e400,
  "b": "\\u0041 \\"x\\"",
  "a": [],
  "a": {
    "z": null,
    "y": [
      true,
      {}
    ]
  }
}`,
		);
		expect(await run("json-minify", view.state.doc.toString())).toBe(source);
	});

	it("sorts names at every level", async () => {
		expect(await run("json-sort-keys", '{"b":{"d":1,"c":2.50},"a":3}')).toBe(
			'{\n  "a": 3,\n  "b": {\n    "c": 2.50,\n    "d": 1\n  }\n}',
		);
	});

	it("says what is wrong and changes nothing", async () => {
		expect(await run("json-format", '{"a":1,}')).toBe('{"a":1,}');
		expect(toast).toHaveBeenCalledOnce();
	});
});

describe("Base64 and HTML", () => {
	it("encodes a big file and gives it back", async () => {
		const big = "سلام دنیا 😀\n".repeat(20000);
		const encoded = await run("base64-encode", big);
		expect(toast).not.toHaveBeenCalled();
		expect(await run("base64-decode", encoded)).toBe(big);
	});

	it("reads the web kind, and refuses what is not text", async () => {
		expect(await run("base64-decode", "Pz8_Pj4-")).toBe("???>>>");
		expect(await run("base64-decode", "/////w==")).toBe("/////w==");
		expect(toast).toHaveBeenCalledOnce();
	});

	it("only turns the entities of a page back", async () => {
		const page =
			"\n<textarea>a &lt;b&gt; &amp;amp; &#39;&#x41;&hearts;</textarea>\r\n<p>&copy; 1</p>&#10;.";
		expect(await run("html-unescape", page)).toBe(
			"\n<textarea>a <b> &amp; 'A♥</textarea>\n<p>© 1</p>\n.",
		);
	});
});

describe("letter case", () => {
	it("knows letters with accents and words of any script", async () => {
		expect(await run("case-title", "«résumé éCOLE don't привет»")).toBe(
			"Résumé École Don't Привет",
		);
		expect(await run("case-snake", "«parseHTTPServerÉtat»")).toBe(
			"parse_http_server_état",
		);
		expect(await run("case-camel", "«état du serveur»")).toBe("étatDuServeur");
	});

	it("changes the word at the cursor, never the whole file", async () => {
		expect(await run("case-camel", "let my_long|_name = other_name;\n")).toBe(
			"let myLongName = other_name;\n",
		);
		expect(selected()).toBe("myLongName");
		expect(await run("case-upper", "a b\n|\nc d")).toBe("a b\n\nc d");
		expect(toast).toHaveBeenCalledOnce();
	});

	it("keeps lines and their indentation", async () => {
		expect(await run("case-constant", "«  first name\n\n\tlast name»")).toBe(
			"  FIRST_NAME\n\n\tLAST_NAME",
		);
	});
});

describe("lines", () => {
	it("keeps the line break at the end of a file where it is", async () => {
		expect(await run("sort-lines-asc", "b\nc\na\n")).toBe("a\nb\nc\n");
		expect(await run("number-lines", "x\ny\n")).toBe("1. x\n2. y\n");
		expect(await run("join-lines", "a\n  b\n\nc\n")).toBe("a b c\n");
	});

	it("takes whole lines when a line is only partly selected", async () => {
		expect(await run("sort-lines-asc", "x\nbe«ta\nalp»ha\ny")).toBe(
			"x\nalpha\nbeta\ny",
		);
		expect(selected()).toBe("alpha\nbeta");
		// A selection that ends at the start of a line does not include it.
		expect(await run("sort-lines-asc", "«b\na\n»0")).toBe("a\nb\n0");
	});

	it("turns tabs and spaces around with the tab size of the editor", async () => {
		const four = EditorState.tabSize.of(4);
		expect(await run("tabs-to-spaces", "\ta\n\t\tb\nab\tc", four)).toBe(
			"    a\n        b\nab  c",
		);
		expect(await run("spaces-to-tabs", "    a\n      b\nc    d", four)).toBe(
			"\ta\n\t  b\nc    d",
		);
	});
});

describe("changing the text", () => {
	it("leaves a read-only file alone and says so", async () => {
		const locked = EditorState.readOnly.of(true);
		expect(await run("sort-lines-asc", "b\na", locked)).toBe("b\na");
		expect(toast).toHaveBeenCalledOnce();
	});

	it("takes text with Windows line breaks", async () => {
		const { insertAtCursor, replaceRange } = await import(
			"builtins/editorUtils"
		);
		await run("word-count", "ab|");
		insertAtCursor(view, "1\r\n2\r\n");
		expect(view.state.selection.main.head).toBe(view.state.doc.length);
		replaceRange(view, 0, view.state.doc.length, "x\r\ny\r\nz");
		expect(selected()).toBe("x\ny\nz");
	});
});

describe("Markdown contents", () => {
	it("links to the headings as the preview and GitHub name them", async () => {
		const { renderMarkdown, findTarget } = await import(
			"pages/markdownPreview/renderer"
		);
		const source = [
			"|## What's new?",
			"### C++ & C#",
			"## Café [link](x.md) `code_1`",
			"## What's new?",
			"```",
			"## not a heading",
			"```",
			"نیا",
			"---",
			"",
		].join("\n");
		const made = await run("markdown-toc", source);
		expect(made.split("\n").slice(0, 5)).toEqual([
			"- [What's new?](#whats-new)",
			"  - [C++ & C#](#c--c)",
			"- [Café link code\\_1](#café-link-code_1)",
			"- [What's new?](#whats-new-1)",
			"- [نیا](#نیا)",
		]);
		const page = document.createElement("div");
		page.innerHTML = await renderMarkdown(made);
		const links = [...page.querySelectorAll("li a")];
		expect(links).toHaveLength(5);
		for (const link of links) {
			const target = findTarget(page, link.getAttribute("href").slice(1));
			expect(target?.textContent).toBe(link.textContent);
		}
	});
});

describe("bookmarks", () => {
	it("opens the file again when it was closed", async () => {
		await run("bookmark-toggle", "one\ntw|o");
		editorManager.files = [];
		openFile.mockImplementation(async () => {
			view.dispatch({ selection: { anchor: 0 } });
			editorManager.files = [editorManager.activeFile];
		});
		answers.select = "0";
		await commands.get("bookmark-list").exec();
		expect(openFile).toHaveBeenCalledWith("file:///p/a.md", { render: true });
		await vi.waitFor(() =>
			expect(view.state.selection.main.head).toBe("one\n".length),
		);
	});
});

describe("names for the terminal", () => {
	it("says why it does not run a name or address", async () => {
		answers.select = "__custom__";
		answers.prompt = "git; reboot";
		await commands.get("apk-install").exec();
		answers.prompt = "https://github.com/a b";
		await commands.get("git-clone").exec();
		expect(runInTerminal).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledTimes(2);
		answers.prompt = "ripgrep fd";
		await commands.get("apk-install").exec();
		expect(runInTerminal.mock.lastCall[0]).toContain("apk add ripgrep fd");
	});
});
