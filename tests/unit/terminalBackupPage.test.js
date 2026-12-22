// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => []);
const answer = vi.hoisted(() => ({ agreed: true, folder: null }));
const loading = vi.hoisted(() => ({ shown: false }));
vi.mock("dialogs/alert", () => ({
	default: (title, text) => said.push(`${title}: ${text}`),
}));
vi.mock("dialogs/confirm", () => ({ default: async () => answer.agreed }));
vi.mock("components/toast", () => ({ default: (text) => said.push(text) }));
vi.mock("dialogs/loader", () => ({
	default: {
		showTitleLoader: () => {
			loading.shown = true;
		},
		removeTitleLoader: () => {
			loading.shown = false;
		},
	},
}));
vi.mock("lib/platform", () => ({ default: { isIOS: false } }));
vi.mock("pages/fileBrowser", () => ({ default: async () => answer.folder() }));
vi.mock("utils/helpers", () => ({
	default: {
		isCancelled: (error) => /cancel/i.test(error.message || error),
		errorMessage: (error) => error.message || error,
		error: (error) => said.push(`Error: ${error.message || error}`),
	},
}));
const { backupTerminal, restoreTerminal } = await import(
	"settings/terminalBackup"
);

let steps;
let copyFails;

beforeEach(() => {
	said.length = 0;
	steps = [];
	copyFails = false;
	answer.agreed = true;
	answer.folder = () => ({ url: "content://sd/Backups" });
	globalThis.strings = {
		success: "Success",
		"backup successful": "Backup successful",
		"restored successfully": "Restored",
	};
	globalThis.Bridge = { file: { dataDirectory: "file:///kite/" } };
	globalThis.sdcard = {
		openDocumentFile: (done) => done({ uri: "content://sd/my.tar" }),
	};
	globalThis.system = {
		copyToUri(from, folder, name, done, failed) {
			steps.push(`copy ${from} to ${folder}`);
			setTimeout(() => {
				steps.push("copied");
				copyFails ? failed("No space left on device") : done();
			}, 20);
		},
	};
	globalThis.Executor = {
		execute: async (command) => steps.push(command.replace("rm -rf", "clear")),
	};
	globalThis.Terminal = {
		backup: async () => "file:///kite/aterm_backup.tar",
		restore: async () => steps.push("restore"),
	};
});

const CLEAR = "clear $PREFIX/aterm_backup.*";

describe("saving the terminal", () => {
	it("says so when the copy is complete, and leaves no second copy", async () => {
		await backupTerminal();
		expect(steps).toEqual([
			"copy file:///kite/aterm_backup.tar to content://sd/Backups",
			"copied",
			CLEAR,
		]);
		expect(said).toEqual(["Success: Backup successful."]);
	});

	it.each([
		["the copy", () => (copyFails = true), "No space left on device"],
		[
			"packing",
			() => {
				Terminal.backup = async () => {
					throw "tar: write error";
				};
			},
			"tar: write error",
		],
	])("tells when %s fails", async (step, prepare, reason) => {
		prepare();
		await backupTerminal();
		expect(said).toEqual([`Error: ${reason}`]);
		expect(steps.at(-1)).toBe(CLEAR);
		expect(loading.shown).toBe(false);
	});

	it("stays silent when no folder is chosen", async () => {
		answer.folder = () => {
			throw new Error("User cancelled");
		};
		await backupTerminal();
		expect([said, steps]).toEqual([[], []]);
	});
});

describe("restoring the terminal", () => {
	it("waits for the whole archive", async () => {
		await restoreTerminal();
		expect(steps).toEqual([
			CLEAR,
			"copy content://sd/my.tar to file:///kite/",
			"copied",
			"restore",
			CLEAR,
		]);
		expect(said).toEqual(["Success: Restored."]);
	});

	it("does not touch Linux when the archive could not be copied", async () => {
		copyFails = true;
		await restoreTerminal();
		expect(steps).not.toContain("restore");
		expect(said).toEqual(["Error: No space left on device"]);
	});

	it("does nothing without a yes", async () => {
		answer.agreed = false;
		await restoreTerminal();
		expect(steps).toEqual([]);
	});
});
