import { beforeEach, expect, it, vi } from "vitest";

const { palette, commands } = vi.hoisted(() => ({
	palette: vi.fn(),
	commands: [
		{ name: "copy", description: "Copy" },
		{ name: "find", description: "Find <text>", key: "Ctrl-<|Ctrl-F" },
		{ name: "run", description: "Run" },
	],
}));
vi.mock("components/palette", () => ({ default: palette }));
vi.mock("cm/commandRegistry", () => ({
	getRegisteredCommands: () => commands,
	executeCommand: () => true,
}));
vi.mock("cm/editorReadOnly", () => ({ focusEditorIfEditable: vi.fn() }));
vi.mock("utils/helpers", () => ({
	default: { parseJSON: (text) => (text ? JSON.parse(text) : null) },
}));
const { default: commandPalette } = await import("palettes/commandPalette");

beforeEach(() => {
	const store = new Map();
	vi.stubGlobal("strings", { "recently used": "Recent" });
	vi.stubGlobal("editorManager", { editor: {} });
	vi.stubGlobal("localStorage", {
		getItem: (key) => store.get(key) ?? null,
		setItem: (key, value) => store.set(key, value),
	});
});

it("shows the command that was used last first", async () => {
	await commandPalette();
	const [list, select] = palette.mock.lastCall;
	const names = () => list().map(({ value }) => value);
	expect(names()).toEqual(["copy", "find", "run"]);
	for (const name of ["copy", "run", "find"]) select(name);
	expect(names()).toEqual(["find", "run", "copy"]);
	select("copy");
	expect(names()).toEqual(["copy", "find", "run"]);
	// One that an extension took with it.
	select("gone");
	expect(names()).toEqual(["copy", "find", "run"]);
});

it("shows names and keys as they are", async () => {
	await commandPalette();
	const { text } = palette.mock.lastCall[0]()[1];
	expect(text).toContain("Find &lt;text&gt;");
	expect(text).toContain("<small>Ctrl-&lt;</small>");
});
