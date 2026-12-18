import { expect, it, vi } from "vitest";
import { loadSourceModule } from "../helpers/loadSourceModule";

it("reinstalls backed-up extensions from the store and reports missing ones", async () => {
	const store = [
		{ id: "first", name: "First", repository: "o/first" },
		{ id: "second", name: "Second", repository: "o/second" },
	];
	const extensionStore = {
		list: vi.fn(async () => store),
		install: vi.fn(async () => {}),
	};
	const confirm = vi
		.fn()
		.mockResolvedValueOnce(true)
		.mockResolvedValueOnce(false);
	const alert = vi.fn();
	const backup = loadSourceModule(
		"src/settings/backupRestore.js",
		{
			fileSystem: (url) => ({
				readFile: async () => {
					if (url !== "file:///backup.json")
						throw new Error(`Unexpected file: ${url}`);
					return JSON.stringify({
						installedPlugins: ["first", "second", "gone"],
					});
				},
			}),
			"components/settingsPage": vi.fn(),
			"components/toast": vi.fn(),
			"dialogs/alert": alert,
			"dialogs/confirm": confirm,
			"dialogs/loader": {
				create: () => ({ show() {}, hide() {}, destroy() {}, setMessage() {} }),
			},
			"lib/extensionStore": extensionStore,
			"lib/settings": {},
			"lib/installPlugin": vi.fn(),
			"pages/fileBrowser": vi.fn(),
			"utils/helpers": {},
			"utils/Uri": {},
			"utils/Url": { join: (...parts) => parts.join("/") },
		},
		{
			strings: new Proxy(
				{ restore: { capitalize: () => "Restore" } },
				{ get: (target, key) => target[key] ?? key },
			),
		},
	).default;

	await backup.restore("file:///backup.json");

	expect(extensionStore.install.mock.calls).toEqual([[store[0]], [store[1]]]);
	const summary = confirm.mock.calls[1][1];
	expect(summary).toContain("restored: 2");
	expect(summary).toContain("gone: plugin not found");
	expect(alert).not.toHaveBeenCalled();
});
