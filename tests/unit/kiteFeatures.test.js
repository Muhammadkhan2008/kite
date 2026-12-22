// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({ default: vi.fn() }));
vi.mock("ai/config", () => ({
	default: { getKey: vi.fn(), hasKey: vi.fn() },
}));

import clis, { quote } from "agentCli/clis";
import aiConfig from "ai/config";
import extensionStore from "lib/extensionStore";
import profile from "lib/profile";
import registry from "../../extensions/registry.json";

afterEach(() => {
	localStorage.clear();
	vi.resetAllMocks();
});

describe("extension store", () => {
	it("lists about thirty extensions with unique ids", () => {
		const ids = registry.extensions.map((item) => item.id);
		expect(ids.length).toBeGreaterThanOrEqual(30);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("resolves bundled downloads and icons inside the app", async () => {
		globalThis.ASSETS_DIRECTORY = "file:///android_asset/bundle";
		const entry = registry.extensions.find((item) =>
			item.download.startsWith("bundled:"),
		);
		expect(await extensionStore.resolveDownload(entry)).toBe(
			`file:///android_asset/bundle/extensions/${entry.id}.zip`,
		);
		expect(extensionStore.iconUrl(entry)).toBe(
			`extensions/icons/${entry.id}.png`,
		);
	});

	it("keeps bundled entries listed when a saved registry is older", () => {
		localStorage.setItem(
			"kite.extensionRegistry",
			JSON.stringify({ version: 1, extensions: [registry.extensions.at(-1)] }),
		);
		expect(extensionStore.cached()).toHaveLength(registry.extensions.length);
	});
});

describe("profile", () => {
	it("makes initials from one or more names", () => {
		expect(profile.initials("ada")).toBe("A");
		expect(profile.initials("Ada  King Lovelace")).toBe("AL");
		expect(profile.initials("  ")).toBe("");
	});

	it("stores updates and notifies listeners", () => {
		const listener = vi.fn();
		const off = profile.onChange(listener);
		profile.update({ name: "Sam" });
		expect(profile.get()).toMatchObject({ name: "Sam", plan: "free" });
		expect(listener).toHaveBeenCalledOnce();
		off();
	});
});

describe("agent CLIs", () => {
	it("quotes prompts for the shell", () => {
		expect(quote("it's")).toBe(`'it'"'"'s'`);
	});

	it("builds one-shot commands and resumes later turns", () => {
		const byId = Object.fromEntries(clis.map((cli) => [cli.id, cli]));
		expect(byId.claude.command("fix it", false)).toBe(
			"claude -p --allowedTools mcp__kite__open_file,mcp__kite__open_folder,mcp__kite__get_editor_state,mcp__kite__get_problems --permission-mode acceptEdits 'fix it'",
		);
		expect(byId.claude.command("more", true)).toContain("claude -p -c ");
		expect(byId.codex.command("go", true)).toContain("resume --last 'go'");
		expect(byId.opencode.command("go", false)).toBe("opencode run 'go'");
		expect(byId.gemini.command("go", true)).toBe(
			"gemini --skip-trust --yolo -p 'go'",
		);
	});

	it("asks for a key only when no supported provider has one", async () => {
		const { default: runner } = await import("agentCli/runner");
		const opencode = clis.find((cli) => cli.id === "opencode");
		aiConfig.hasKey.mockImplementation((id) => id === "groq");
		expect(runner.missingKey(opencode)).toBeNull();
		aiConfig.hasKey.mockReturnValue(false);
		expect(runner.missingKey(opencode)).toBe("anthropic");
	});
});
