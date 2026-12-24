// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
globalThis.strings = { problems: "Problems" };
const settings = vi.hoisted(() => ({ value: { editorTheme: "one_dark" } }));
vi.mock("lib/settings", () => ({
	default: {
		...settings,
		update: (change) => Object.assign(settings.value, change),
	},
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("cm/themes", () => ({
	getThemes: () => [
		{ id: "one_dark", caption: "One Dark" },
		{ id: "kite-ember-glow", caption: "Ember Glow" },
	],
}));

const { default: problemsButton } = await import("components/problemsButton");
const { default: themeButton } = await import("pages/plugin/themeButton");
const { default: toast } = await import("components/toast");

describe("the number of problems", () => {
	it("is in the header, before the menu, only while there are some", () => {
		const $header = document.createElement("header");
		$header.innerHTML = "<span class='menu'></span>";
		const button = problemsButton($header);
		const $button = () => $header.querySelector(".problems-button");
		button.show(0);
		expect($button()).toBe(null);
		button.show(3);
		button.show(4);
		expect($header.children).toHaveLength(2);
		expect($header.lastChild.className).toBe("menu");
		expect($button().dataset.count).toBe("4");
		button.show(250);
		expect($button().dataset.count).toBe("99+");
		expect($button().getAttribute("aria-label")).toBe("Problems: 250");
		button.show(0);
		expect($button()).toBe(null);
	});
});

describe("an extension with an editor theme", () => {
	const setTheme = vi.fn(() => true);
	beforeEach(() => {
		settings.value.editorTheme = "one_dark";
		vi.stubGlobal("editorManager", { editor: { setTheme } });
	});

	it("can be used with one tap", () => {
		const $button = themeButton("Ember Glow Theme");
		expect($button.textContent.trim()).toBe("Use this theme");
		$button.click();
		expect(setTheme).toHaveBeenCalledWith("kite-ember-glow");
		expect(settings.value.editorTheme).toBe("kite-ember-glow");
		expect($button.textContent.trim()).toBe("In use");
		expect($button.disabled).toBe(true);
	});

	it("says so when the editor refuses it", () => {
		setTheme.mockReturnValueOnce(false);
		const $button = themeButton("Ember Glow Theme");
		$button.click();
		expect(toast).toHaveBeenCalled();
		expect(settings.value.editorTheme).toBe("one_dark");
	});

	it("is not guessed for other extensions", () => {
		expect(themeButton("Word Counter")).toBe(null);
		expect(themeButton("Theme")).toBe(null);
	});
});
