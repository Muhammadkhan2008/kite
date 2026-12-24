// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
vi.mock("ai/config", () => ({
	default: {
		value: { permissionMode: "edits" },
		activeProvider: () => ({}),
		activeModel: () => "test/small-model",
		providerName: () => "Relay",
		isReady: () => true,
		onChange: () => () => {},
	},
}));
vi.mock("ai/cloud", () => ({ default: { onChange: () => () => {} } }));
vi.mock("ai/mentionList", () => ({
	default: () => ({
		$el: document.createElement("div"),
		$button: document.createElement("span"),
		hide: vi.fn(),
	}),
}));
vi.mock("ai/pictureTray", () => ({
	default: () => ({
		$el: document.createElement("div"),
		$button: document.createElement("span"),
		list: [],
		clear: vi.fn(),
	}),
}));
vi.mock("agent/workspace", () => ({
	getWorkspace: async () => ({ name: "shop" }),
	missingProject: () => null,
	onProjectChange: () => () => {},
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));

const { default: createComposer } = await import("ai/composer");
const onSubmit = vi.fn();
const onStop = vi.fn();
let composer;
const $ = (selector) => composer.$el.querySelector(selector);
const shown = () =>
	[".ai-stop", ".ai-send"].filter((it) => !$(it).hidden).join(" ");
const type = (text) => {
	composer.$input.value = text;
	composer.$input.dispatchEvent(new Event("input"));
};

beforeEach(() => {
	vi.clearAllMocks();
	composer = createComposer({ onSubmit, onStop });
});

it("has Send alone, and Stop alone while a task runs", () => {
	expect(shown()).toBe(".ai-send");
	composer.setBusy(true);
	expect(shown()).toBe(".ai-stop");
	$(".ai-stop").click();
	expect(onStop).toHaveBeenCalledOnce();
	expect(onSubmit).not.toHaveBeenCalled();
	composer.setBusy(false);
	expect(shown()).toBe(".ai-send");
});

it("has both when there is something to say to the running task", () => {
	composer.setBusy(true);
	type("  ");
	expect(shown()).toBe(".ai-stop");
	type("Use yarn");
	expect(shown()).toBe(".ai-stop .ai-send");
	$(".ai-send").click();
	expect(onSubmit).toHaveBeenCalledExactlyOnceWith("Use yarn");
	expect(onStop).not.toHaveBeenCalled();
	composer.clear();
	expect(shown()).toBe(".ai-stop");
	composer.setText("Back again");
	expect(shown()).toBe(".ai-stop .ai-send");
});
