// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
const getWorkspace = vi.hoisted(() => vi.fn(async () => ({ name: "shop" })));
const model = vi.hoisted(() => ({ name: "test/small-model" }));
vi.mock("ai/config", () => ({
	default: {
		value: { permissionMode: "edits" },
		activeProvider: () => ({}),
		activeModel: () => model.name,
		providerName: () => "Relay",
		isReady: () => true,
		onChange: () => () => {},
	},
}));
vi.mock("ai/cloud", () => ({ default: { onChange: () => () => {} } }));
vi.mock("ai/commandList", () => ({
	default: () => ({ $el: document.createElement("div"), hide: vi.fn() }),
}));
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
	getWorkspace,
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

it("names the model, or asks for one", () => {
	expect($(".ai-model").textContent).toBe("Relay · small-model ▾");
	expect($(".ai-model").classList.contains("warn")).toBe(false);
	model.name = "";
	composer.refresh();
	expect($(".ai-model").textContent).toBe("Relay · choose a model ▾");
	expect($(".ai-model").classList.contains("warn")).toBe(true);
	model.name = "test/small-model";
});

it("names the project that is open now, whichever answer comes last", async () => {
	const name = () => $(".folder-outline").nextElementSibling.textContent;
	await vi.waitFor(() => expect(name()).toBe("shop"));
	let answer;
	getWorkspace.mockReturnValueOnce(new Promise((done) => (answer = done)));
	composer.refresh();
	composer.refresh();
	answer({ name: "public" });
	await new Promise((done) => setTimeout(done));
	expect(name()).toBe("shop");
});
