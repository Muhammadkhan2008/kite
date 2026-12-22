// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const device = vi.hoisted(() => ({ dark: false }));
const settings = vi.hoisted(() => ({
	value: { appTheme: "kite" },
	update: vi.fn((changed) => Object.assign(settings.value, changed)),
	on: vi.fn(),
}));
vi.mock("lib/settings", () => ({ default: settings }));
// There is no canvas here to read colors from.
vi.mock("utils/color", () => ({
	default: () => ({ dim: () => ({ hex: "#000" }), hex: "#000" }),
}));
vi.mock("lib/fonts", () => ({ default: { setFont: vi.fn() } }));
vi.mock("lib/systemConfiguration", () => ({
	isDeviceDarkTheme: () => device.dark,
}));
vi.mock("settings/terminalSettings", () => ({
	updateActiveTerminals: vi.fn(),
}));

window.tag = tag;
window.DOES_SUPPORT_THEME = true;
window.system = { setUiTheme: vi.fn() };
document.head.get = (selector) => document.head.querySelector(selector);
const { updateSystemTheme } = await import("theme/preInstalled");
const { default: themes } = await import("theme/list");
themes.init();

const editorTheme = () => settings.value.editorTheme;
/** The phone starts Kite, or changes, in this mode. */
const phoneIs = (mode) => {
	device.dark = mode === "dark";
	updateSystemTheme(device.dark);
};

beforeEach(() => {
	localStorage.clear();
	window.editorManager = null;
	settings.value = { appTheme: "system", editorTheme: "githubLight" };
});

describe("the editor theme with the System app theme", () => {
	it("follows the device while the user picked nothing", () => {
		phoneIs("light");
		expect(editorTheme()).toBe("githubLight");
		phoneIs("dark");
		expect(editorTheme()).toBe("kiteDark");
		phoneIs("light");
		expect(editorTheme()).toBe("githubLight");
	});

	it("stays what the user picked, after a restart and in dark mode", () => {
		phoneIs("light");
		for (const picked of ["kite-matcha", "kiteDark"]) {
			settings.value.editorTheme = picked;
			phoneIs("light");
			phoneIs("dark");
			phoneIs("light");
			expect(editorTheme()).toBe(picked);
		}
	});

	it("follows the device again when the user picks System again", async () => {
		phoneIs("light");
		settings.value.editorTheme = "kite-matcha";
		device.dark = false;
		await themes.apply("system", true);
		expect(editorTheme()).toBe("githubLight");
		phoneIs("dark");
		expect(editorTheme()).toBe("kiteDark");
	});
});
