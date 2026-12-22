import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadSourceModule } from "../helpers/loadSourceModule";

const ROOT = "file:///storage/emulated/0/shop";
let index;
let scans;

beforeEach(() => {
	vi.useFakeTimers({ now: 1_000_000 });
	scans = [];
	const sdcard = {
		workspaceScan: vi.fn((options, onEvent) =>
			scans.push({ options, onEvent }),
		),
		workspaceClear: vi.fn((roots, resolve) => resolve()),
		workspaceCancel: vi.fn((id, resolve) => resolve?.()),
	};
	index = loadSourceModule(
		"src/lib/fileIndex.js",
		{ "./settings": { value: {} }, "./platform": { isIOS: false } },
		{ sdcard, Date },
	).default;
});

afterEach(() => vi.useRealTimers());

it("scans an open folder again when its index is old, under the same name", async () => {
	await open(100);
	expect(await index.refreshStale([ROOT])).toBe(false);
	expect(scans).toHaveLength(1);

	vi.advanceTimersByTime(6000);
	const again = index.refreshStale([ROOT]);
	expect(scans).toHaveLength(2);
	expect(scans[1].options).toMatchObject({ rootUrl: ROOT, title: "My shop" });
	// Asking twice at once does not start it twice.
	expect(await index.refreshStale([ROOT])).toBe(false);
	expect(scans).toHaveLength(2);
	scans[1].onEvent({ type: "done" });
	expect(await again).toBe(true);
});

it("leaves a slow folder alone for longer", async () => {
	await open(3000);
	vi.advanceTimersByTime(30_000);
	expect(await index.refreshStale([ROOT])).toBe(false);
	vi.advanceTimersByTime(31_000);
	void index.refreshStale([ROOT]);
	expect(scans).toHaveLength(2);
});

it("does not scan a folder that was never indexed or was closed", async () => {
	expect(await index.refreshStale([ROOT])).toBe(false);
	await open(100);
	await index.clear([ROOT]);
	vi.advanceTimersByTime(60_000);
	expect(await index.refreshStale([ROOT])).toBe(false);
	expect(scans).toHaveLength(1);
});

/** Opens the folder; its scan takes `took` ms. */
async function open(took) {
	const scan = index.scan({ url: ROOT, name: "My shop" });
	vi.advanceTimersByTime(took);
	scans.at(-1).onEvent({ type: "done" });
	await scan;
}
