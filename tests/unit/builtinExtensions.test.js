import { describe, expect, it, vi } from "vitest";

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
});
