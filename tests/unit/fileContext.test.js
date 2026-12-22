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

const { default: withFile, sendable } = await import("ai/fileContext");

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

it("leaves a secret file out of older questions when Kite Cloud takes over", () => {
	ai.cloud = false;
	ai.include = true;
	open("api/.env", "TOKEN=1234\n```\nMORE=5678");
	const history = [{ role: "user", content: withFile("Why?"), extra: 1 }];
	open("app.js", "let a = 1;");
	history.push({ role: "user", content: withFile("And this?") });
	expect(sendable(history)[0].content).toContain("1234");
	ai.cloud = true;
	expect(sendable(history)).toEqual([
		{ role: "user", content: "Why?" },
		{ role: "user", content: expect.stringContaining("let a = 1;") },
	]);
});
