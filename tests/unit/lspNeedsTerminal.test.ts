// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock("components/toast", () => ({ default: toast }));
vi.mock("dialogs/confirm", () => ({ default: confirm }));
vi.mock("dialogs/loader", () => ({ default: {} }));
vi.mock("components/lspStatusBar", () => ({ default: {} }));
vi.mock("lib/notificationManager", () => ({
	default: { pushNotification: push },
}));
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

it("offers a server with a button, so a tap on the card installs nothing", async () => {
	Object.assign(globalThis, {
		strings: {
			install: "Install",
			"lsp-install-notification": "{server} is not installed. Tap to install.",
		},
	});
	const { installServer } = await import("cm/lsp/serverLauncher");
	const server = {
		id: "ty",
		label: "Python (ty)",
		launcher: { install: { kind: "shell", command: "apk add ty" } },
	};
	const answer = installServer(server as never, "install", {
		promptConfirm: true,
	});
	const [offer] = push.mock.calls[0];
	expect(offer.action).toBeUndefined();
	expect(offer.actions.map(({ text }: { text: string }) => text)).toEqual([
		"Install",
	]);
	offer.onDismiss();
	expect(await answer).toBe(false);
});

/** What opening a file of this language does on a phone without Linux. */
async function open(id: string) {
	const { ensureServerRunning } = await import("cm/lsp/serverLauncher");
	const server = { id, launcher: { command: id } };
	await expect(ensureServerRunning(server as never)).rejects.toMatchObject({
		code: "LSP_SERVER_UNAVAILABLE",
	});
}
