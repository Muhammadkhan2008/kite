// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const found = vi.hoisted(() => ({ list: [] }));
vi.mock("cm/lsp/diagnostics", () => ({ getLspDiagnostics: () => found.list }));
vi.mock("cm/editorReadOnly", () => ({ focusEditorIfEditable: vi.fn() }));
vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("lib/editorFile", () => ({ default: class {} }));
vi.mock("utils/helpers", () => ({ default: { showAd: vi.fn() } }));
vi.mock("pages/problems/previewProblems", () => ({
	default: () => ({ $el: "", stop: vi.fn() }),
}));
const preview = vi.hoisted(() => ({ changed: () => {} }));
vi.mock("preview/problems", () => ({
	default: {
		onChange(callback) {
			preview.changed = callback;
			return () => {};
		},
	},
}));
vi.mock("components/page", () => ({
	default: () =>
		Object.assign(
			Object.defineProperty(document.createElement("main"), "body", {
				set(content) {
					this.append(content);
				},
			}),
			{
				hide() {
					this.remove();
				},
			},
		),
}));
vi.mock("agent/workspace", () => ({
	projectFolder: () => ({ url: "file:///shop" }),
}));
vi.mock("ai/chatPanel", () => ({ openAgent: vi.fn() }));
vi.mock("components/inlineEdit", () => ({ default: vi.fn() }));
globalThis.tag = tag;
globalThis.strings = { problems: "Problems" };
globalThis.app = document.body;

const { openAgent } = await import("ai/chatPanel");
const { default: inlineEdit } = await import("components/inlineEdit");
const { countProblems } = await import("lib/fileProblems");
const { default: problemsPage } = await import("pages/problems/problems");

const line = { number: 1, from: 0 };
const doc = {
	length: 9,
	lines: 1,
	lineAt: () => line,
	line: () => ({ text: "	const a = ;" }),
};
const state = { doc, field: () => {} };
const file = { id: "a", type: "editor", name: "a.js", session: state };
const say = (severity, message) => ({ severity, message, from: 0 });

beforeEach(() => {
	document.body.innerHTML = "";
	vi.clearAllMocks();
	Object.assign(file, { filename: "a.js", uri: "file:///shop/src/my%20a.js" });
	globalThis.addedFolder = [{ url: "file:///shop" }];
	globalThis.editorManager = { files: [file] };
	found.list = [
		say("hint", "'a' is never read"),
		say("warning", "Unreachable code"),
		say("info", "Could be const"),
		say("error", "Unexpected token"),
	];
});

const fix = () => document.querySelector(".preview-actions button");

describe("problems of the open files", () => {
	it("says so when there are none, and only then", () => {
		const isEmpty = () => !document.querySelector(".no-problems").hidden;
		found.list = [];
		problemsPage();
		expect(isEmpty()).toBe(true);
		const $problem = document.createElement("details");
		$problem.className = "single-file";
		document.querySelector("#problems").append($problem);
		preview.changed();
		expect(isEmpty()).toBe(false);
		document.body.innerHTML = "";
		found.list = [say("error", "Unexpected token")];
		problemsPage();
		expect(isEmpty()).toBe(false);
	});

	it("are counted without hints, which every healthy file has", () => {
		expect(countProblems(file, state)).toBe(2);
		found.list = [say("hint", "'a' is never read")];
		expect(countProblems(file, state)).toBe(0);
		const session = {
			getAnnotations: () => [{ type: "error" }, { type: "info" }, null],
		};
		expect(countProblems({ session }, { doc: "" })).toBe(1);
	});

	it("are listed with the errors first", () => {
		problemsPage();
		const rows = [...document.querySelectorAll(".problem-message")];
		expect(rows.map((it) => it.dataset.type)).toEqual([
			"error",
			"warning",
			"info",
			"info",
		]);
		expect(document.querySelector(".more-problems")).toBe(null);
	});

	it("go to the agent with their lines, without hints", () => {
		problemsPage();
		expect(fix().textContent.trim()).toBe("Fix with agent");
		fix().click();
		const [task] = openAgent.mock.calls[0];
		expect(task).toContain("in src/my a.js.");
		expect(task).toContain("- line 1, `const a = ;`: Unexpected token");
		expect(task.indexOf("Unreachable")).toBeGreaterThan(
			task.indexOf("Unexpected"),
		);
		expect(task).not.toContain("never read");
		expect(document.querySelector("main")).toBe(null);
	});

	it("of a file outside the project are fixed with an edit of the file", () => {
		file.uri = "file:///other/a.js";
		const gotoLine = vi.fn();
		Object.assign(editorManager, { editor: { gotoLine }, switchFile: vi.fn() });
		problemsPage();
		expect(fix().textContent.trim()).toBe("Fix with AI");
		fix().click();
		expect(editorManager.switchFile).toHaveBeenCalledWith("a");
		expect(gotoLine).toHaveBeenCalledWith(1, 0);
		const [{ instruction }] = inlineEdit.mock.calls[0];
		expect(instruction).toContain("`const a = ;`: Unexpected token");
		expect(openAgent).not.toHaveBeenCalled();
	});

	it("have no button for hints only, or in a secret file", () => {
		file.filename = ".env";
		problemsPage();
		expect(fix()).toBe(null);
		document.body.innerHTML = "";
		file.filename = "a.js";
		found.list = [say("hint", "'a' is never read")];
		problemsPage();
		expect(fix()).toBe(null);
	});

	it("do not fill the page with thousands of rows", () => {
		found.list = Array.from({ length: 5000 }, () => say("hint", "never read"));
		found.list.push(say("error", "Unexpected token"));
		problemsPage();
		const rows = document.querySelectorAll(".problem-message");
		expect(rows).toHaveLength(200);
		expect(rows[0].textContent.trim()).toBe("Unexpected token");
		expect(document.querySelector("summary").textContent).toBe("a.js (5001)");
		expect(document.querySelector(".more-problems").textContent).toBe(
			"and 4801 more",
		);
	});
});
