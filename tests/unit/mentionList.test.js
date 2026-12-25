// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
const project = vi.hoisted(() => ({ url: "" }));
const files = vi.hoisted(() => ({
	"file:///shop": ["cart.js"],
	"file:///blog": ["post.md"],
}));
const projectFiles = vi.hoisted(() => vi.fn(async (url) => files[url]));
vi.mock("agent/projectFiles", () => ({ default: projectFiles }));
vi.mock("agent/workspace", () => ({
	getWorkspace: async () => ({ url: project.url }),
}));
vi.mock("ai/mentions", () => ({ mention: (path) => `@${path}` }));
vi.mock("utils/helpers", () => ({
	default: { getIconForFile: () => "file", getIconForFolder: () => "folder" },
}));

const { default: mentionList } = await import("ai/mentionList");
let $input;
let list;

beforeEach(() => {
	globalThis.editorManager = { files: [] };
	projectFiles.mockClear();
	project.url = "file:///shop";
	$input = document.createElement("textarea");
	document.body.replaceChildren($input);
	$input.focus();
	list = mentionList($input, vi.fn());
});

it("names the files of the project that is chosen now", async () => {
	await type("@");
	expect(names()).toEqual(["cart.js"]);
	await type("@c");
	expect(projectFiles).toHaveBeenCalledTimes(1);

	project.url = "file:///blog";
	await type("@");
	expect(names()).toEqual(["post.md"]);
});

it("offers no file of the last project while the new one is read", async () => {
	await type("@");
	project.url = "file:///blog";
	projectFiles.mockReturnValueOnce(new Promise(() => {}));
	await type("@");
	expect(list.$el.hidden).toBe(true);
});

async function type(text) {
	$input.value = text;
	$input.setSelectionRange(text.length, text.length);
	$input.dispatchEvent(new Event("input"));
	await new Promise((done) => setTimeout(done));
}

function names() {
	return [...list.$el.querySelectorAll(".name")].map((it) => it.textContent);
}
