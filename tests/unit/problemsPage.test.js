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
vi.mock("components/page", () => ({
	default: () =>
		Object.defineProperty(document.createElement("main"), "body", {
			set(content) {
				this.append(content);
			},
		}),
}));
globalThis.tag = tag;
globalThis.strings = { problems: "Problems" };
globalThis.app = document.body;

const { countProblems } = await import("lib/fileProblems");
const { default: problemsPage } = await import("pages/problems/problems");

const line = { number: 1, from: 0 };
const state = { doc: { length: 9, lineAt: () => line }, field: () => {} };
const file = { id: "a", type: "editor", name: "a.js", session: state };
const say = (severity, message) => ({ severity, message, from: 0 });

beforeEach(() => {
	document.body.innerHTML = "";
	globalThis.editorManager = { files: [file] };
	found.list = [
		say("hint", "'a' is never read"),
		say("warning", "Unreachable code"),
		say("info", "Could be const"),
		say("error", "Unexpected token"),
	];
});

describe("problems of the open files", () => {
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
