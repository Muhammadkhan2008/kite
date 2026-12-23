import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("fileSystem", () => ({
	default: (url) => ({ stat: async () => ({ url }) }),
}));
vi.mock("lib/ajax", () => ({ default: vi.fn() }));
vi.mock("utils/encodings", () => ({ decode: vi.fn(), encode: vi.fn() }));
vi.mock("utils/helpers", () => ({
	default: { getStatMtime: (stat) => looked.push(stat.url) },
}));

const looked = [];
const { default: internalFs } = await import("fileSystem/internalFs");
const { default: watchFolder } = await import("lib/watchFolder");
const { default: toTerminalPath } = await import("utils/terminalPath");
const { default: Url } = await import("utils/Url");

const SDCARD = "file:///storage/emulated/0";

beforeEach(() => {
	looked.length = 0;
	vi.useFakeTimers();
	vi.stubGlobal("strings", {});
	vi.stubGlobal("document", { visibilityState: "visible" });
});

afterEach(() => vi.useRealTimers());

it("gives the terminal the path of a folder with a percent sign", () => {
	expect(toTerminalPath(`${SDCARD}/50% off/a.js`)).toBe(
		"/storage/emulated/0/50% off/a.js",
	);
});

it("watches folders whose name has a # or a space", async () => {
	const watched = [];
	vi.stubGlobal("sdcard", { watchFolder: (url) => watched.push(url) });
	const tree =
		"content://com.android.externalstorage.documents/tree/primary%3A";
	const stops = [
		watchFolder(`${SDCARD}/C# Projects`, () => {}),
		watchFolder(`${tree}My%20App::primary:My App`, () => {}),
	];
	expect(watched).toEqual([
		`${SDCARD}/C%23%20Projects`,
		"file:///sdcard/My%20App",
	]);
	await vi.advanceTimersByTimeAsync(5000);
	// The file system encodes the address itself. Looked at once at the start
	// and once after five seconds.
	const folders = [`${SDCARD}/C# Projects`, "file:///sdcard/My App"];
	expect(looked).toEqual([...folders, ...folders]);
	for (const stop of stops) stop();
});

it("does not copy over a file in a folder whose name has a space", async () => {
	const onPhone = [
		`${SDCARD}/a.txt`,
		`${SDCARD}/My App`,
		`${SDCARD}/My App/a.txt`,
	].map(Url.safe, Url);
	const copyTo = vi.fn();
	// As the app does it: main.js encodes every address.
	vi.stubGlobal("window", {
		resolveLocalFileSystemURL(url, done, fail) {
			const nativeURL = Url.safe(url);
			if (!onPhone.includes(nativeURL)) return fail({ code: 1 });
			done({ nativeURL, name: Url.basename(url), copyTo });
		},
	});
	await expect(
		internalFs.moveOrCopy("copyTo", `${SDCARD}/a.txt`, `${SDCARD}/My App`),
	).rejects.toBeTruthy();
	expect(copyTo).not.toHaveBeenCalled();
});
