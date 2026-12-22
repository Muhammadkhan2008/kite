import { expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ cloud: true, include: true }));
vi.mock("ai/config", () => ({
	default: {
		get value() {
			return { includeFileContext: ai.include };
		},
		activeProvider: () => ({ cloud: ai.cloud }),
	},
}));
vi.mock("builtins/editorUtils", () => ({
	activeLanguage: () => ({ filename: editorManager.activeFile.filename }),
	selectedText: () => "",
}));

const { default: withFile } = await import("ai/fileContext");

function open(filename, text) {
	globalThis.editorManager = {
		activeFile: { type: "editor", filename },
		editor: { state: { doc: { toString: () => text } } },
	};
}

it("does not send a secret file to Kite Cloud with a question", () => {
	open(".env", "TOKEN=1234");
	expect(withFile("Why?")).not.toContain("1234");
	expect(withFile("Why?")).toContain("was not sent");
	open("app.js", "let a = 1;");
	expect(withFile("Why?")).toContain("let a = 1;");
});

it("sends it to the user's own provider, and nothing when that is off", () => {
	ai.cloud = false;
	open(".env", "TOKEN=1234");
	expect(withFile("Why?")).toContain("1234");
	ai.include = false;
	expect(withFile("Why?")).toBe("Why?");
});
