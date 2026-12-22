import { beforeEach, describe, expect, it, vi } from "vitest";

const confirm = vi.hoisted(() => vi.fn());
vi.mock("dialogs/confirm", () => ({ default: confirm }));
vi.mock("dialogs/multiPrompt", () => ({ default: vi.fn() }));
vi.mock("utils/helpers", () => ({ default: {} }));

describe("the phone's storage in the file browser", () => {
	let page;
	let granted;
	const opened = vi.fn();
	beforeEach(async () => {
		vi.resetModules();
		vi.clearAllMocks();
		granted = true;
		vi.stubGlobal("ANDROID_SDK_INT", 34);
		vi.stubGlobal("localStorage", {
			getItem: () => null,
			setItem() {},
			removeItem() {},
		});
		vi.stubGlobal("Bridge", {
			file: { externalRootDirectory: "file:///storage/emulated/0/" },
		});
		vi.stubGlobal("system", {
			hasGrantedStorageManager: (done) => done(String(granted)),
			requestStorageManager: opened,
		});
		page = await import("pages/fileBrowser/phoneStorage");
	});

	it("opens by its path with All files access", async () => {
		const storages = [];
		expect(await page.addPhoneStorage(storages)).toBe(true);
		expect(storages).toMatchObject([
			{
				name: "Internal storage",
				url: "file:///storage/emulated/0/",
				isDirectory: true,
			},
		]);
	});

	it("asks on a tap without it, and shows the list again when the user is back", async () => {
		granted = false;
		const storages = [];
		expect(await page.addPhoneStorage(storages)).toBe(false);
		expect(storages).toMatchObject([{ name: "Internal storage", url: "" }]);

		const events = new EventTarget();
		vi.stubGlobal("document", events);
		confirm.mockResolvedValue(true);
		const reload = vi.fn();
		await page.askForPhoneStorage(reload);
		expect(confirm.mock.calls[0][1]).toContain(
			"folders in your phone's storage",
		);
		expect(opened).toHaveBeenCalledTimes(1);
		expect(reload).not.toHaveBeenCalled();
		events.dispatchEvent(new Event("resume"));
		events.dispatchEvent(new Event("resume"));
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it("leaves Android 10 and older as it was", async () => {
		vi.stubGlobal("ANDROID_SDK_INT", 29);
		const storages = [];
		expect(await page.addPhoneStorage(storages)).toBe(false);
		expect(storages).toEqual([]);
	});
});
