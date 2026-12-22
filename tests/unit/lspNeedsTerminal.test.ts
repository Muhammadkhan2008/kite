// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
vi.mock("components/toast", () => ({ default: toast }));
vi.mock("dialogs/confirm", () => ({ default: confirm }));
vi.mock("dialogs/loader", () => ({ default: {} }));
vi.mock("components/lspStatusBar", () => ({ default: {} }));
vi.mock("lib/notificationManager", () => ({ default: {} }));
vi.mock("utils/helpers", () => ({ default: {} }));

beforeEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
	localStorage.clear();
	Object.assign(globalThis, {
		strings: {},
		Terminal: { isInstalled: async () => false },
	});
});

it("says once that a language needs the terminal, without a dialog", async () => {
	await open("python");
	await open("typescript");
	expect(confirm).not.toHaveBeenCalled();
	expect(toast).toHaveBeenCalledTimes(1);
	expect(toast.mock.calls[0][0]).toContain("Open the terminal once");
});

it("stays quiet for someone who asked not to be told", async () => {
	localStorage.setItem("dontAskTerminalRequiredForLsp", "true");
	await open("python");
	expect(toast).not.toHaveBeenCalled();
});

/** What opening a file of this language does on a phone without Linux. */
async function open(id: string) {
	const { ensureServerRunning } = await import("cm/lsp/serverLauncher");
	const server = { id, launcher: { command: id } };
	await expect(ensureServerRunning(server as never)).rejects.toMatchObject({
		code: "LSP_SERVER_UNAVAILABLE",
	});
}
