// @vitest-environment happy-dom
import { closeBrackets } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { settings, config, chat, toast, file } = vi.hoisted(() => ({
	settings: { value: { ai: { tabComplete: true } } },
	config: { cloud: false, ready: true },
	chat: vi.fn(),
	toast: vi.fn(),
	file: { filename: "app.js" },
}));
vi.mock("lib/settings", () => ({ default: settings }));
vi.mock("lib/fonts", () => ({ default: { family: (name) => name } }));
vi.mock("ai/config", () => ({
	default: {
		activeProvider: () => config,
		isReady: () => config.ready,
		tabModel: () => "small-model",
	},
}));
vi.mock("ai/client", () => ({ default: chat }));
vi.mock("ai/agentEvents", () => ({ failureText: (error) => error.message }));
vi.mock("builtins/editorUtils", () => ({ activeLanguage: () => file }));
vi.mock("components/toast", () => ({ default: toast }));

const { default: aiTab, suggestHere } = await import("cm/aiTab");
await import("ai/tabComplete");

let view;
const open = (doc, extensions = []) => {
	view = new EditorView({
		parent: document.body,
		state: EditorState.create({
			doc,
			selection: { anchor: doc.length },
			extensions: [aiTab(), extensions],
		}),
	});
	// happy-dom fires selectionchange too early for a really focused editor.
	Object.defineProperty(view, "hasFocus", { value: true });
};
const type = (text) => {
	const { head } = view.state.selection.main;
	view.dispatch({
		changes: { from: head, insert: text },
		selection: { anchor: head + text.length },
		userEvent: "input.type",
	});
};
const press = (key) =>
	runScopeHandlers(view, new KeyboardEvent("keydown", { key }), "editor");
const pause = () => vi.advanceTimersByTimeAsync(700);
const ghost = () =>
	[...view.dom.querySelectorAll(".cm-ai-ghost")]
		.map((el) => el.firstChild.textContent)
		.join("\n");
const text = () => view.state.doc.toString();

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	vi.setSystemTime(Date.now() + 1e6);
	settings.value.ai.tabComplete = true;
	Object.assign(config, { cloud: false, ready: true });
	file.filename = "app.js";
	chat.mockResolvedValue("<insert>log(price);\nnext();</insert>");
});
afterEach(() => {
	view.destroy();
	vi.useRealTimers();
});

describe("AI Tab", () => {
	it("suggests after a pause and puts it in with Tab", async () => {
		open("const price = 5;\n");
		type("console.");
		await vi.advanceTimersByTimeAsync(300);
		expect(chat).not.toHaveBeenCalled();
		await pause();
		expect(ghost()).toBe("log(price);\nnext();");
		expect(text()).toBe("const price = 5;\nconsole.");
		const [{ messages, model }] = chat.mock.calls[0];
		expect(messages[0].content).toContain("console.<cursor/>");
		expect(model).toBe("small-model");
		expect(press("Tab")).toBe(true);
		expect(text()).toBe("const price = 5;\nconsole.log(price);\nnext();");
		expect(ghost()).toBe("");
		expect(view.state.selection.main.head).toBe(text().length);
	});

	it("takes it with a tap, too, and lets Escape close it", async () => {
		open("a");
		type(".");
		await pause();
		view.dom.querySelector(".cm-ai-ghost").click();
		expect(text()).toBe("a.log(price);\nnext();");
		await pause();
		expect(press("Escape")).toBe(true);
		expect(ghost()).toBe("");
		expect(press("Tab")).toBe(false);
	});

	it("goes on when the same text is typed, without a new request", async () => {
		open("console");
		type(".");
		await pause();
		type("lo");
		expect(ghost()).toBe("g(price);\nnext();");
		await pause();
		expect(chat).toHaveBeenCalledOnce();
		type("x");
		expect(ghost()).toBe("");
	});

	it("drops an answer that comes after more typing", async () => {
		const answers = [];
		chat.mockImplementation(
			({ signal }) =>
				new Promise((resolve) => answers.push({ resolve, signal })),
		);
		open("a");
		type(".");
		await pause();
		type("b");
		expect(answers[0].signal.aborted).toBe(true);
		answers[0].resolve("<insert>old()</insert>");
		await vi.advanceTimersByTimeAsync(10);
		expect(ghost()).toBe("");
	});

	it("does not ask when it is off, in the middle of a line, or for a secret file", async () => {
		settings.value.ai.tabComplete = false;
		open("a");
		type(".");
		await pause();
		settings.value.ai.tabComplete = true;
		file.filename = ".env";
		type("KEY=");
		await pause();
		file.filename = "app.js";
		view.dispatch({ selection: { anchor: 1 } });
		type("z");
		await pause();
		expect(chat).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
	});

	it("asks between brackets that were closed for the user", async () => {
		open("log", [closeBrackets()]);
		type("()");
		view.dispatch({ selection: { anchor: 4 } });
		type("a");
		await pause();
		expect(chat).toHaveBeenCalledOnce();
	});

	it("spares the daily limit of Kite Cloud, but answers when asked", async () => {
		config.cloud = true;
		open("a");
		type(".");
		await pause();
		expect(chat).not.toHaveBeenCalled();
		suggestHere(view);
		await vi.advanceTimersByTimeAsync(10);
		expect(ghost()).toBe("log(price);\nnext();");
	});

	it("says once why it fails, then rests for a minute", async () => {
		chat.mockRejectedValue(new Error("401: wrong key"));
		open("a");
		type(".");
		await pause();
		expect(toast.mock.calls).toEqual([["AI suggestions: 401: wrong key"]]);
		type("b");
		await pause();
		expect(chat).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(60000);
		type("c");
		await pause();
		expect(chat).toHaveBeenCalledTimes(2);
		expect(toast).toHaveBeenCalledOnce();
	});

	it("tells what is missing when it was asked for by hand", async () => {
		config.ready = false;
		open("a");
		suggestHere(view);
		await vi.advanceTimersByTimeAsync(10);
		expect(toast).toHaveBeenCalledWith(
			"Set up a provider in AI settings first",
		);
	});
});
