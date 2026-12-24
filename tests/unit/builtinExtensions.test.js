// @vitest-environment happy-dom
import tag from "html-tag-js";
import { describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
globalThis.editorManager = { on: vi.fn(), off: vi.fn(), files: [] };

vi.mock("ai/chatPanel", () => ({ default: [], openChat: vi.fn() }));
vi.mock("ai/actions", () => ({
	aiChatCommands: [{ name: "ai-chat" }],
	aiEditCommands: [{ name: "ai-refactor" }],
}));
for (const id of [
	"components/toast",
	"dialogs/color",
	"dialogs/prompt",
	"dialogs/select",
	"lib/editorFile",
	"lib/openFile",
	"fileSystem",
	"builtins/terminalRunner",
]) {
	vi.doMock(id, () => ({ default: vi.fn(), projectPathInTerminal: vi.fn() }));
}
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));

const selectionItems = vi.hoisted(() => new Map());
vi.mock("lib/selectionMenu", () => ({
	default: {
		add(...[onclick, , , , { id }]) {
			selectionItems.set(id, onclick);
			return () => selectionItems.delete(id);
		},
	},
}));

const { default: extensions } = await import("builtins/extensions");

describe("built-in extensions", () => {
	it("ships at least 20 extensions with unique ids", () => {
		expect(extensions.length).toBeGreaterThanOrEqual(20);
		const ids = extensions.map((extension) => extension.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("registers commands with unique names", async () => {
		const names = [];
		for (const extension of extensions) {
			expect(extension.name).toBeTruthy();
			expect(extension.description).toBeTruthy();
			await extension.activate({
				addCommand: (command) => names.push(command.name),
				addCommands: (commands) => names.push(...commands.map((c) => c.name)),
				addSidebarApp: () => {},
				onDispose: () => {},
			});
		}
		expect(names.length).toBeGreaterThan(60);
		expect(new Set(names).size).toBe(names.length);
	});

	it("takes its item out of the selection menu when it is switched off", async () => {
		const disposers = [];
		await extensions
			.find(({ id }) => id === "ai-code-actions")
			.activate({
				addCommands: () => {},
				onDispose: (dispose) => disposers.push(dispose),
			});
		globalThis.acode = { execCommand: vi.fn() };
		selectionItems.get("ai-edit")();
		// Commands of extensions are not among those of acode.exec().
		expect(acode.execCommand).toHaveBeenCalledWith("ai-edit");
		for (const dispose of disposers) dispose();
		expect(selectionItems.has("ai-edit")).toBe(false);
	});
});
