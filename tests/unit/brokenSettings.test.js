// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const files = vi.hoisted(() => new Map());
vi.mock("fileSystem", () => ({
	default: (...parts) => {
		const path = parts.join("/").replace(/\/+/g, "/");
		return {
			exists: async () => files.has(path),
			readFile: async () => files.get(path),
			writeFile: async (text) => files.set(path, text),
			createFile: async (name, text = "") =>
				files.set(`${path}/${name}`.replace(/\/+/g, "/"), text),
		};
	},
}));
const toast = vi.fn();
vi.mock("lib/fonts", () => ({ default: {} }));
vi.mock("lib/adRewards", () => ({ default: {} }));
vi.mock("lib/startAd", () => ({ default: vi.fn() }));
vi.mock("theme/list", () => ({ default: { update: vi.fn() } }));
vi.mock("theme/preInstalled", () => ({ default: [] }));
vi.mock("theme/builder", () => ({
	default: class {
		static fromJSON = () => ({});
		toJSON = () => ({});
	},
}));
vi.mock("lib/systemConfiguration", () => ({ isDeviceDarkTheme: () => true }));

beforeEach(() => {
	vi.resetModules();
	files.clear();
	toast.mockClear();
	window.DATA_STORAGE = "/kite";
	window.strings = {};
	window.toast = toast;
});

async function start() {
	const { default: settings } = await import("lib/settings");
	await settings.init();
	return settings;
}

it("keeps a settings.json with a mistake in it, and says so", async () => {
	const mine = '{ "fontSize": "18px",, }';
	for (let round = 0; round < 2; round++) {
		files.set("/kite/settings.json", mine);
		vi.resetModules();
		const settings = await start();
		expect(settings.value.fontSize).toBe("12px");
		expect(files.get("/kite/settings.broken.json")).toBe(mine);
	}
	expect(toast.mock.calls[0][0]).toMatch(/kept as settings.broken.json/);
});

it("reads a good one and makes no copy", async () => {
	files.set("/kite/settings.json", '{ "fontSize": "18px" }');
	const settings = await start();
	expect(settings.value.fontSize).toBe("18px");
	expect(files.has("/kite/settings.broken.json")).toBe(false);
	expect(toast).not.toHaveBeenCalled();
});
