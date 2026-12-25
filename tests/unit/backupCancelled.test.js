// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const { alert, choose, dialog } = vi.hoisted(() => ({
	alert: vi.fn(),
	choose: vi.fn(),
	dialog: { show() {}, hide() {}, setMessage() {}, destroy: vi.fn() },
}));
vi.mock("dialogs/alert", () => ({ default: alert }));
vi.mock("dialogs/loader", () => ({ default: { create: () => dialog } }));
vi.mock("pages/fileBrowser", () => ({ default: choose }));
vi.mock("lib/config", () => ({ default: {} }));
vi.mock("lib/startAd", () => ({ hideAd() {}, setBannerSuppressed() {} }));
vi.mock("lib/extensionStore", () => ({ default: {} }));
vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("fileSystem", () => ({
	default: () => ({
		exists: async () => false,
		lsDir: async () => [],
		readFile: async () => "{}",
	}),
}));
vi.mock("components/settingsPage", () => ({
	default: (title, items, callback) => {
		page.callback = callback;
		return { show() {} };
	},
}));
const page = {};

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal("strings", {
		backup: { capitalize: () => "Backup" },
		restore: { capitalize: () => "Restore" },
		error: "Error",
		"backup/restore note": "",
	});
	vi.stubGlobal("PLUGIN_DIR", "file:///plugins");
	vi.stubGlobal("DATA_STORAGE", "file:///data");
	vi.stubGlobal("KEYBINDING_FILE", "file:///keys.json");
	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.spyOn(console, "warn").mockImplementation(() => {});
});

it("says nothing when no folder was chosen for the backup", async () => {
	const cancelled = Object.assign(Error("User cancelled"), { code: 0 });
	choose.mockRejectedValueOnce(cancelled);
	await backup();
	expect(choose).toHaveBeenCalledOnce();
	expect(alert).not.toHaveBeenCalled();
});

it("says why a backup did not work", async () => {
	choose.mockRejectedValueOnce(Error("No space left"));
	await backup();
	expect(alert.mock.calls[0][1]).toContain("No space left");
});

async function backup() {
	const { default: backupRestore } = await import("settings/backupRestore");
	backupRestore();
	page.callback("backup");
	await vi.waitFor(() => expect(dialog.destroy).toHaveBeenCalled());
}
