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

	it("installs its own extensions from inside the app", async () => {
		globalThis.ASSETS_DIRECTORY = "file:///android_asset/bundle";
		const [entry] = extensionStore.cached();
		const zip = `file:///android_asset/bundle/extensions/${entry.id}.zip`;
		expect(await extensionStore.resolveDownload(entry)).toBe(zip);
		expect(extensionStore.iconUrl(entry)).toBe(
			`extensions/icons/${entry.id}.png`,
		);
		const old = { ...entry, version: "0.1.0", download: "bundled:x.zip" };
		expect(await extensionStore.resolveDownload(old)).toBe(zip);
	});

	it("takes a newer version of its own extensions from the internet", async () => {
		const [entry, other] = registry.extensions;
		save([
			{ ...entry, version: "99.0.0" },
			{ ...other, version: "0.0.1" },
			{ ...entry, id: "someone.else", icon: "https://example.com/i.png" },
		]);
		const listed = Object.fromEntries(
			extensionStore.cached().map((item) => [item.id, item]),
		);
		expect(await extensionStore.resolveDownload(listed[entry.id])).toBe(
			entry.download,
		);
		expect(listed[other.id].version).toBe(other.version);
		expect(extensionStore.iconUrl(listed["someone.else"])).toBe(
			"https://example.com/i.png",
		);
	});

	it("keeps bundled entries listed when a saved registry is older", () => {
		save([registry.extensions.at(-1)]);
		expect(extensionStore.cached()).toHaveLength(registry.extensions.length);
	});

	function save(extensions) {
		localStorage.setItem(
			"kite.extensionRegistry",
			JSON.stringify({ version: 1, extensions }),
		);
	}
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
		const codex = clis.find((cli) => cli.id === "codex");
		aiConfig.hasKey.mockImplementation((id) => id === "custom");
		expect(runner.missingKey(codex)).toBeNull();
		aiConfig.hasKey.mockReturnValue(false);
		expect(runner.missingKey(codex)).toBe("openai");
	});

	it("asks for no key when the CLI has free models of its own", async () => {
		const { default: runner } = await import("agentCli/runner");
		const opencode = clis.find((cli) => cli.id === "opencode");
		aiConfig.hasKey.mockReturnValue(false);
		expect(runner.missingKey(opencode)).toBeNull();
	});
});
