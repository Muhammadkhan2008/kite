// @vitest-environment happy-dom
import { history, undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
const { chat, config, toast, select, openChat, openAiSettings, stack } =
	vi.hoisted(() => ({
		chat: vi.fn(),
		config: { cloud: false, ready: true },
		toast: vi.fn(),
		select: vi.fn(),
		openChat: vi.fn(),
		openAiSettings: vi.fn(),
		stack: { push: vi.fn(), remove: vi.fn() },
	}));
vi.mock("ai/client", () => ({ default: chat }));
vi.mock("ai/config", () => ({
	default: {
		value: { maxTokens: 4096 },
		activeProvider: () => config,
		isReady: () => config.ready,
		needsModel: () => !!config.isModelMissing,
		providerName: () => "Relay",
	},
}));
vi.mock("ai/agentEvents", () => ({ failureText: (error) => error.message }));
vi.mock("ai/chatPanel", () => ({ openChat }));
vi.mock("ai/composer", () => ({ openAiSettings }));
vi.mock("agent/projectRules", () => ({ currentRules: async () => "Tabs" }));
vi.mock("components/toast", () => ({ default: toast }));
vi.mock("dialogs/select", () => ({ default: select }));
vi.mock("lib/actionStack", () => ({ default: stack }));

const { default: inlineEdit } = await import("components/inlineEdit");
const { default: editRange } = await import("ai/editRange");
const { readEdit } = await import("ai/askForEdit");
const { default: applyEdit } = await import("ai/applyEdit");

let view;
let file;
const code = (text) => `<new_code>\n${text}\n</new_code>`;
const text = () => view.state.doc.toString();
const $ = (selector) => document.querySelector(`.inline-edit ${selector}`);
const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
const open = (doc, anchor = 0, head = anchor) => {
	view?.destroy();
	view = new EditorView({
		parent: document.querySelector("main"),
		state: EditorState.create({
			doc,
			selection: { anchor, head },
			extensions: [history()],
		}),
	});
	// happy-dom fires selectionchange too early for a really focused editor.
	view.focus = vi.fn();
	file = { id: "1", type: "editor", filename: "app.js", makeActive: vi.fn() };
	globalThis.editorManager = {
		activeFile: file,
		editor: view,
		files: [file],
		getFile: (id) => editorManager.files.find((it) => it.id === id),
	};
};
const ask = async (words) => {
	$(".edit-input").value = words;
	$(".edit-send").click();
	await wait();
};

beforeEach(() => {
	vi.clearAllMocks();
	chat.mockReset();
	Object.assign(config, { cloud: false, ready: true });
	document.body.innerHTML = '<div id="root"><main></main></div>';
	open("let a = 1;\nlet b = 2;\nlet c = 3;\n", 13, 16);
});

describe("what is edited", () => {
	const state = (doc, anchor, head = anchor) =>
		EditorState.create({ doc, selection: { anchor, head } });

	it("is the whole lines of a selection", () => {
		const doc = "one\ntwo\nthree\nfour";
		expect(editRange(state(doc, 5, 9))).toMatchObject({
			text: "two\nthree",
			label: "Lines 2–3",
		});
		// Down to the start of line 3: that line is not meant.
		expect(editRange(state(doc, 4, 8))).toMatchObject({
			text: "two",
			label: "Line 2",
		});
	});

	it("is the file, or the part around the cursor of a long one", () => {
		expect(editRange(state("one\ntwo", 2)).text).toBe("one\ntwo");
		const long = Array.from({ length: 1000 }, (_, i) =>
			i % 10 ? `line ${i + 1}` : "",
		).join("\n");
		const part = editRange(state(long, long.indexOf("line 500")));
		expect(part.label).toBe("Lines 401–591");
		expect(part.text.length).toBeLessThan(long.length / 4);
	});

	it("is a place for new code in an empty file or when asked for", () => {
		expect(editRange(state("\n\n", 1))).toMatchObject({ from: 1, to: 1 });
		expect(editRange(state("one\ntwo", 3), true).text).toBe("");
	});
});

describe("the answer of the model", () => {
	it("is read with or without tags, and keeps the file's last line break", () => {
		expect(readEdit(code("let x;"), "let y;\n").code).toBe("let x;\n");
		expect(readEdit("Sure!\n```js\nlet x;\n```", "let y;").code).toBe("let x;");
		expect(readEdit(code("```js\nlet x;\n```"), "let y;").code).toBe("let x;");
		expect(readEdit(code("  a\n\n  b"), "a").code).toBe("  a\n\n  b");
	});

	it("can hold Markdown fences", () => {
		const markdown = "# Use\n\n```sh\nnpm i\n```";
		expect(readEdit(code(markdown), "# Use").code).toBe(markdown);
	});

	it("is never used when it was cut off", () => {
		expect(() => readEdit("<new_code>\nlet x", "let y;")).toThrow("cut off");
		expect(() => readEdit("  ", "let y;")).toThrow("empty");
		expect(readEdit("Which file?", "a").message).toBe("Which file?");
	});
});

describe("the sheet", () => {
	it("shows the diff first, and changes the file only when told to", async () => {
		chat.mockResolvedValue(code("let total = 2;"));
		inlineEdit();
		expect($("strong").textContent).toBe("Line 2");
		await ask("Better name");
		const { messages, settings, rules } = chat.mock.lastCall[0];
		expect(messages[0].content).toContain("<code>\nlet b = 2;\n</code>");
		expect(messages[0].content).toContain("Instruction: Better name");
		expect(settings.maxTokens).toBeGreaterThanOrEqual(4096);
		expect(rules).toBe("Tabs");
		expect($(".ai-diff .add").textContent).toBe("+ let total = 2;");
		expect($(".ai-diff .del").textContent).toBe("- let b = 2;");
		expect(text()).toContain("let b = 2;");
		$(".use").click();
		expect(text()).toBe("let a = 1;\nlet total = 2;\nlet c = 3;\n");
		expect($(".edit-head")).toBe(null);
		undo(view);
		expect(text()).toContain("let b = 2;");
	});

	it("goes on from the answer when more is asked", async () => {
		chat.mockResolvedValueOnce(code("let total = 2;"));
		chat.mockResolvedValueOnce(code("const total = 2;"));
		inlineEdit({ instruction: "Better name" });
		await wait();
		await ask("Make it const");
		const { messages } = chat.mock.lastCall[0];
		expect(messages.map(({ role }) => role)).toEqual([
			"user",
			"assistant",
			"user",
		]);
		expect(messages[2].content).toMatch(/^Make it const/);
		$(".use").click();
		expect(text()).toContain("const total = 2;");
	});

	it("keeps the question after a failure or Stop, and changes nothing", async () => {
		chat.mockRejectedValueOnce(new Error("No internet"));
		inlineEdit();
		await ask("Fix it");
		expect($(".edit-status").textContent).toBe("No internet");
		expect($(".edit-input").value).toBe("Fix it");
		chat.mockImplementationOnce(
			({ signal }) =>
				new Promise((_, reject) =>
					signal.addEventListener("abort", () =>
						reject(Object.assign(new Error("x"), { name: "AbortError" })),
					),
				),
		);
		$(".edit-send").click();
		await wait();
		expect($(".edit-status").textContent).toBe("Asking Relay…");
		$(".edit-send").click();
		await wait();
		expect($(".edit-status").hidden).toBe(true);
		expect(text()).toContain("let b = 2;");
	});

	it("shows words of the model as words", async () => {
		chat.mockResolvedValueOnce("Which name do you want?");
		inlineEdit({ instruction: "Rename" });
		await wait();
		expect($(".edit-status").textContent).toBe("Which name do you want?");
		expect($(".edit-result").hidden).toBe(true);
		chat.mockResolvedValueOnce(code("let b = 2;"));
		await ask("b");
		expect($(".edit-status").textContent).toBe("Nothing to change here.");
	});

	it("does not send a secret file to Kite Cloud", () => {
		config.cloud = true;
		file.filename = ".env";
		inlineEdit({ instruction: "Fix it" });
		expect(toast.mock.lastCall[0]).toContain("secret");
		expect(chat).not.toHaveBeenCalled();
		expect($(".edit-head")).toBe(null);
		config.ready = false;
		inlineEdit();
		expect(openAiSettings).toHaveBeenCalledOnce();
		Object.assign(config, { ready: true, cloud: false, isModelMissing: true });
		inlineEdit({ instruction: "Fix it" });
		config.isModelMissing = false;
		expect(toast.mock.lastCall[0]).toContain("Choose a model");
		expect(openAiSettings).toHaveBeenCalledTimes(2);
		expect(chat).not.toHaveBeenCalled();
	});

	it("writes new code at the cursor, and can put a copy below", async () => {
		chat.mockResolvedValue(code("next();"));
		inlineEdit({ atCursor: true, instruction: "Call next" });
		await wait();
		$(".use").click();
		expect(text()).toContain("let bnext(); = 2;");
		expect(view.state.selection.main.head).toBe(16 + "next();".length);

		open("let a = 1;", 0, 5);
		chat.mockResolvedValue(code("let a = 2;"));
		select.mockResolvedValueOnce("below");
		inlineEdit({ instruction: "Another" });
		await wait();
		$(".edit-result button:nth-child(2)").click();
		await wait();
		expect(text()).toBe("let a = 1;\nlet a = 2;");
	});

	it("opens once, and the back button closes it", () => {
		inlineEdit();
		inlineEdit();
		expect(document.querySelectorAll(".inline-edit")).toHaveLength(1);
		stack.push.mock.lastCall[0].action();
		expect(document.querySelectorAll(".inline-edit")).toHaveLength(0);
	});

	it("does not touch a file that was closed or changed there", async () => {
		chat.mockResolvedValue(code("let total = 2;"));
		inlineEdit({ instruction: "Better name" });
		await wait();
		view.dispatch({ changes: { from: 11, to: 21, insert: "gone();" } });
		$(".use").click();
		expect(text()).toContain("gone();");
		expect(toast.mock.lastCall[0]).toContain("changed since");
		expect($(".use")).not.toBe(null);
		editorManager.files = [];
		$(".use").click();
		expect(toast.mock.lastCall[0]).toContain("was closed");
	});
});

describe("the new code", () => {
	it("finds its place again after typing elsewhere", () => {
		const doc = "a();\nb();\na();\n";
		open(doc, 10, 14);
		const range = editRange(view.state);
		view.dispatch({ changes: { from: 0, insert: "// first\n" } });
		expect(applyEdit(view, range, "c();")).toBe(true);
		expect(text()).toBe("// first\na();\nb();\nc();\n");
		expect(view.state.selection.main).toMatchObject({ from: 19, to: 19 });
	});

	it("is not put at a place that is only a guess", () => {
		open("a();\n", 0, 4);
		const range = editRange(view.state);
		view.dispatch({ changes: { from: 5, insert: "a();\n" } });
		view.dispatch({ changes: { from: 0, insert: "a();\n" } });
		expect(applyEdit(view, range, "c();")).toBe(false);
	});
});
