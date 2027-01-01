// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
const state = vi.hoisted(() => ({ missing: null }));
vi.mock("agent/workspace", () => ({
	askWorkspace: async () => null,
	missingProject: () => state.missing,
	async getWorkspace() {
		if (state.missing) throw new Error("The project is closed");
		return { name: "shop", terminalPath: "/home/shop" };
	},
}));
vi.mock("agentCli/runner", () => ({
	default: { missingKey: () => null, credential: () => null, policy: "" },
}));
vi.mock("ai/config", () => ({ default: { value: {} } }));
vi.mock("ai/providers", () => ({ getProvider: () => null }));
vi.mock("components/terminalPanel", () => ({ default: {} }));
vi.mock("components/toast", () => ({ default: () => {} }));
vi.mock("devTools/vault", () => ({ default: {} }));
vi.mock("dialogs/confirm", () => ({ default: async () => false }));
vi.mock("dialogs/prompt", () => ({ default: async () => null }));

const { default: createPanel } = await import("agentCli/panel");

afterEach(() => {
	state.missing = null;
});

it("names the folder a CLI works in, also after it was closed", async () => {
	const cli = { id: "codex", name: "Codex", description: "", policy: "" };
	const [, , , init, , onSelected] = createPanel(cli);
	const $panel = document.createElement("div");
	init($panel);
	const $folder = $panel.querySelector(".cli-folder");
	await vi.waitFor(() => expect($folder.textContent).toBe("/home/shop"));
	state.missing = { name: "shop" };
	// Nobody waits for it, so an error here would be one of the whole page.
	await expect(onSelected()).resolves.toBeUndefined();
	expect($folder.textContent).toBe("shop (closed)");
});

it("says that a CLI with free models works without a key", () => {
	const cli = {
		id: "opencode",
		name: "OpenCode",
		description: "",
		policy: "",
		isFree: true,
	};
	const [, , , init] = createPanel(cli);
	const $panel = document.createElement("div");
	init($panel);
	expect($panel.textContent).toContain("Works without an API key");
	expect($panel.textContent).not.toContain("Add API key");
});
