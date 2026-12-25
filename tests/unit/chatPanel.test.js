// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
const { agent, tasks, saved, box } = vi.hoisted(() => ({
	agent: { said: [], canResume: false },
	tasks: [],
	saved: { close: vi.fn() },
	box: { text: "", busy: false },
}));
/** A request that only ends when it is stopped. */
const untilStopped = (signal) =>
	new Promise((_, reject) => {
		tasks.push(signal);
		signal.addEventListener("abort", () =>
			reject(Object.assign(Error("Stopped"), { name: "AbortError" })),
		);
	});
vi.mock("agent/agent", () => ({
	default: class {
		constructor() {
			Object.assign(this, agent, {
				run: (text, events, signal) => untilStopped(signal),
			});
		}
	},
}));
vi.mock("agent/projectRules", () => ({ currentRules: async () => "" }));
vi.mock("agent/workspace", () => ({
	otherProjectOfActiveFile: () => null,
	projectFolder: () => null,
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("components/kiteLogo", () => ({
	default: () => document.createElement("i"),
}));
vi.mock("ai/agentEvents", () => ({
	agentEvents: () => ({}),
	failureText: String,
}));
vi.mock("ai/client", () => ({ default: ({ signal }) => untilStopped(signal) }));
vi.mock("ai/cloud", () => ({
	default: { onChange: () => () => {}, isAvailable: () => false },
}));
vi.mock("ai/cloudNotice", () => ({
	default: () => ({ $el: document.createElement("div"), refresh() {} }),
}));
vi.mock("ai/fileContext", () => ({ default: String, sendable: (it) => it }));
vi.mock("ai/mentions", () => ({ mentionedFiles: async () => ({ text: "" }) }));
vi.mock("ai/ollama", () => ({ default: {}, isLocal: () => false }));
vi.mock("ai/config", () => ({
	default: {
		onChange: () => () => {},
		isReady: () => true,
		needsModel: () => false,
		activeProvider: () => ({ id: "custom" }),
		providerName: () => "Test",
	},
}));
vi.mock("ai/savedChats", () => ({
	default: () => ({
		restore: async () => {},
		close: saved.close,
		list: { $el: document.createElement("div"), toggle() {} },
		chats: {
			agent: { flush: async () => {} },
			ask: { flush: async () => {}, save() {} },
		},
	}),
}));
vi.mock("ai/composer", () => ({
	default: ({ onSubmit, onStop }) => {
		Object.assign(box, { onSubmit, onStop });
		const $input = document.createElement("textarea");
		return {
			$el: document.createElement("div"),
			$input,
			pictures: [],
			setText: (text) => {
				$input.value = text;
			},
			clear: () => {
				$input.value = "";
			},
			setBusy: (busy) => {
				box.busy = busy;
			},
			setPlaceholder() {},
			showPermission() {},
			addPictures() {},
			refresh() {},
		};
	},
	openAiSettings() {},
}));

vi.stubGlobal(
	"ResizeObserver",
	class {
		observe() {}
	},
);

let $panel;
const showAsk = () => $panel.querySelector('[data-mode="ask"]').click();
const newTask = () => $panel.querySelector('[title="New task"]').click();
const stopLines = () => $panel.querySelectorAll(".ai-stop-requested").length;

beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	tasks.length = 0;
	localStorage.clear();
	$panel = document.createElement("div");
	const { default: panel } = await import("ai/chatPanel");
	panel[3]($panel);
	box.onSubmit("Build it");
	await vi.waitFor(() => expect(tasks).toHaveLength(1));
});

it("leaves no 'Stop requested' behind when the other chat was on the screen", async () => {
	showAsk();
	box.onStop();
	expect(tasks[0].aborted).toBe(true);
	expect(stopLines()).toBe(1);
	await vi.waitFor(() => expect(box.busy).toBe(false));
	expect(stopLines()).toBe(0);
});

it("starts a new question without ending what the agent does", async () => {
	showAsk();
	newTask();
	await vi.waitFor(() => expect(saved.close).toHaveBeenCalledWith("ask"));
	expect(tasks[0].aborted).toBe(false);
	expect(box.busy).toBe(true);
});

it("ends the agent's task before its chat starts anew", async () => {
	newTask();
	expect(tasks[0].aborted).toBe(true);
	await vi.waitFor(() => expect(saved.close).toHaveBeenCalledWith("agent"));
	expect(box.busy).toBe(false);
});
