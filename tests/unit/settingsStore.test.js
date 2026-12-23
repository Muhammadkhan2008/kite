// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const files = vi.hoisted(() => new Map());
const slow = vi.hoisted(() => ({ write: null }));
vi.mock("fileSystem", () => ({
	default: (...parts) => {
		const path = parts.join("/").replace(/\/+/g, "/");
		return {
			exists: async () => files.has(path),
			readFile: async () => files.get(path),
			writeFile: async (text) => {
				await slow.write?.(text);
				files.set(path, text);
			},
			createFile: async (name, text = "") =>
				files.set(`${path}/${name}`.replace(/\/+/g, "/"), text),
		};
	},
}));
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
vi.mock("lib/systemConfiguration", () => ({ isDeviceDarkTheme: () => false }));

const saved = () => JSON.parse(files.get("/kite/settings.json"));

async function start() {
	vi.resetModules();
	const { default: settings } = await import("lib/settings");
	await settings.init();
	return settings;
}

beforeEach(() => {
	files.clear();
	slow.write = null;
	window.DATA_STORAGE = "/kite";
	window.strings = {};
	window.toast = vi.fn();
});

it("starts the second time as it did the first time", async () => {
	const first = structuredClone((await start()).value);
	expect(first.appTheme).toBe("system");
	expect((await start()).value).toEqual(first);
});

it("keeps what was picked for the terminal on another page", async () => {
	const settings = await start();
	await settings.update({ terminalSettings: { fontFamily: "Fira Code" } });
	expect((await start()).value.terminalSettings.fontFamily).toBe("Fira Code");
});

it("tells each listener only about its own setting", async () => {
	const settings = await start();
	const font = vi.fn();
	const size = vi.fn();
	const fontAfter = vi.fn();
	settings.on("update:editorFont", font);
	settings.on("update:fontSize", size);
	settings.on("update:editorFont:after", fontAfter);
	await settings.update({ fontSize: "20px", editorFont: "Fira Code" }, false);
	expect(font.mock.calls).toEqual([["Fira Code"]]);
	expect(size.mock.calls).toEqual([["20px"]]);
	expect(fontAfter.mock.calls).toEqual([["Fira Code"]]);
});

it("notices a folder that was added to a list", async () => {
	const settings = await start();
	const refresh = vi.fn();
	settings.on("update:excludeFolders:after", refresh);
	const excludeFolders = [...settings.value.excludeFolders, "**/big/**"];
	await settings.update({ excludeFolders }, false);
	expect(refresh).toHaveBeenCalledWith(excludeFolders);
});

it("saves although a listener of an extension fails", async () => {
	const settings = await start();
	vi.spyOn(console, "error").mockImplementation(() => {});
	settings.on("update:fontSize", () => {
		throw new Error("from an extension");
	});
	await settings.update({ fontSize: "20px" }, false);
	expect(saved().fontSize).toBe("20px");
});

it("goes back to the defaults also the second time", async () => {
	const settings = await start();
	for (let round = 0; round < 2; round++) {
		await settings.update({ fontSize: "20px" }, false);
		settings.value.search.regExp = true;
		await settings.reset();
		expect(settings.value.fontSize).toBe("12px");
		expect(settings.value.search.regExp).toBe(false);
	}
});

it("writes one save after the other", async () => {
	const settings = await start();
	const waits = [40, 1];
	slow.write = () => new Promise((done) => setTimeout(done, waits.shift()));
	await Promise.all([
		settings.update({ fontSize: "20px" }, false),
		settings.update({ fontSize: "21px" }, false),
	]);
	expect(saved().fontSize).toBe("21px");
});

it("an unknown listener takes nobody else's away", async () => {
	const settings = await start();
	const listener = vi.fn();
	settings.on("update:formatter", listener);
	settings.off("update:formatter", () => {});
	settings.off("update:never", () => {});
	await settings.update({ formatter: { javascript: "prettier" } });
	expect(listener).toHaveBeenCalledTimes(1);
	settings.off("update:formatter", listener);
	await settings.update({ formatter: {} });
	expect(listener).toHaveBeenCalledTimes(1);
});
