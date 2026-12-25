// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
Element.prototype.get = Element.prototype.querySelector;
vi.hoisted(() => {
	globalThis.DOES_SUPPORT_THEME = true;
	globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
});
const settings = vi.hoisted(() => ({
	value: { appTheme: "ocean" },
	update: vi.fn(),
	on: vi.fn(),
}));
// It reads colors from a canvas, which happy-dom does not draw.
vi.mock("utils/color", () => ({
	default: (value) => {
		const it = { hex: value, rgba: value, luminance: 1, isDark: false };
		return Object.assign(it, { dim: () => it, darken: () => it });
	},
}));
vi.mock("lib/settings", () => ({ default: settings }));
vi.mock("lib/fonts", () => ({ default: { setFont: vi.fn() } }));
vi.mock("lib/config", () => ({ default: { HAS_PRO: true } }));
vi.mock("lib/systemConfiguration", () => ({ isDeviceDarkTheme: () => false }));
vi.mock("theme/preInstalled", () => ({
	default: [],
	updateSystemTheme: vi.fn(),
}));
vi.mock("theme/systemEditorTheme", () => ({ rememberEditorTheme: vi.fn() }));
vi.mock("theme/terminalTheme", () => ({ default: vi.fn() }));

const { default: themes } = await import("theme/list");
const { default: ThemeBuilder } = await import("theme/builder");
const { default: restoreTheme } = await import("lib/restoreTheme");
const setUiTheme = vi.fn();
const painted = () => setUiTheme.mock.calls.map(([color]) => color);

beforeEach(() => {
	setUiTheme.mockClear();
	vi.stubGlobal("system", { setUiTheme });
	vi.stubGlobal("DOES_SUPPORT_THEME", true);
});

it("leaves Android's bars to the start screen until it is gone", () => {
	document.body.className = "loading";
	const theme = new ThemeBuilder("Ocean", "light", "free");
	theme.primaryColor = "#f4f3ef";
	themes.add(theme);
	expect(themes.applied).toBe(true);
	// A question while it starts dims nothing either.
	restoreTheme(true);
	restoreTheme(false);
	expect(painted()).toEqual([]);

	document.body.className = "";
	themes.showBars();
	expect(painted()).toEqual(["#f4f3ef"]);

	theme.primaryColor = "#102030";
	themes.apply("ocean");
	expect(painted()).toEqual(["#f4f3ef", "#102030"]);
});
