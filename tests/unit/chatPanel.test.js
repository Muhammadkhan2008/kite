// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

globalThis.tag = tag;
const { agent, tasks, fails, saved, box, ask, said } = vi.hoisted(() => ({
	ask: { reply: "" },
	said: [],
	agent: { said: [], canResume: false },
	tasks: [],
	fails: [],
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
				run: (text, events, signal) => {
					said.push(text);
					const failure = fails.shift();
					return failure ? Promise.reject(failure) : untilStopped(signal);
				},
				resume: (events, signal) => {
					said.push("(goes on)");
					return untilStopped(signal);
				},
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
vi.mock("ai/client", () => ({
	default: async ({ signal }) => ask.reply || untilStopped(signal),
}));
vi.mock("sidebarApps", () => ({ default: { open() {} } }));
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
		const $input = document.createElement("textarea");
		Object.assign(box, { onSubmit, onStop, $input });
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
let panel;
const showAsk = () => $panel.querySelector('[data-mode="ask"]').click();
const newTask = () => $panel.querySelector('[title="New task"]').click();
const stopLines = () => $panel.querySelectorAll(".ai-stop-requested").length;

beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	tasks.length = 0;
	said.length = 0;
	ask.reply = "";
	localStorage.clear();
	$panel = document.createElement("div");
	panel = await import("ai/chatPanel");
	panel.default[3]($panel);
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

it("keeps what you are writing when a button elsewhere asks the agent", async () => {
	box.onStop();
	await vi.waitFor(() => expect(box.busy).toBe(false));
	box.$input.value = "Half a thought";
	await panel.openAgent("Fix the problems");
	await vi.waitFor(() => expect(said).toHaveLength(2));
	expect(said[1]).toBe("Fix the problems");
	expect(box.$input.value).toBe("Half a thought");
	await panel.openChat("pasted text", { send: false });
	expect(box.$input.value).toBe("pasted text\n\nHalf a thought");
});

it("offers to go on after a task was paused for its length", async () => {
	box.onStop();
	await vi.waitFor(() => expect(box.busy).toBe(false));
	fails.push(
		Object.assign(Error("Paused after 200 steps."), { code: "steps" }),
	);
	box.onSubmit("Build a big site");
	await vi.waitFor(() => expect($panel.textContent).toContain("Paused after"));
	const $notice = [...$panel.querySelectorAll(".ai-notice")].at(-1);
	expect($notice.classList.contains("error")).toBe(false);
	const $button = $notice.querySelector("button");
	expect($button.textContent.trim()).toBe("Continue");
	$button.click();
	await vi.waitFor(() => expect(said.at(-1)).toBe("(goes on)"));
});

it("gives the code of an answer to the agent", async () => {
	box.onStop();
	await vi.waitFor(() => expect(box.busy).toBe(false));
	showAsk();
	ask.reply = "Do it so:\n```js src/a.js\nrun();\n```";
	box.onSubmit("How do I run it?");
	await vi.waitFor(() =>
		expect($panel.querySelector(".ai-apply")).toBeTruthy(),
	);
	$panel.querySelector(".ai-apply").click();
	await vi.waitFor(() => expect(said).toHaveLength(2));
	expect(said[1]).toContain("How do I run it?");
	expect(said[1]).toContain(ask.reply);
	expect($panel.querySelector(".active").dataset.mode).toBe("agent");
});
