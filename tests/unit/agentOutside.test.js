// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
globalThis.strings = { close: "Close" };

const native = vi.hoisted(() => ({ calls: [], answer: null }));
vi.mock("native/agentWork", () => ({
	default: new Proxy(
		{},
		{
			get: (_, name) =>
				name === "listen"
					? (listener) => {
							native.answer = listener;
						}
					: async (...args) => void native.calls.push([name, ...args]),
		},
	),
}));
const sidebar = vi.hoisted(() => ({ show: null, hide: null }));
vi.mock("components/sidebar", () => ({
	default: {
		on(name, listener) {
			sidebar[name] = listener;
		},
	},
}));

const { default: agentStatus } = await import("ai/agentStatus");
const { default: agentNotices } = await import("ai/agentNotices");
const { default: agentBar } = await import("components/agentBar");

const openChat = vi.fn();
const stop = vi.fn();
const $main = document.body.appendChild(document.createElement("main"));
let isHidden = false;
Object.defineProperty(document, "hidden", { get: () => isHidden });
agentBar($main, openChat);
agentNotices(openChat);

const bar = () => $main.querySelector(".agent-bar");
const mark = () => document.body.dataset.agent;

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	leave(false);
	native.calls = [];
});

afterEach(() => {
	agentStatus.end("idle");
	document.getElementById("sidebar")?.remove();
	vi.useRealTimers();
});

function leave(away) {
	isHidden = away;
	if (away) document.dispatchEvent(new Event("pause"));
	document.dispatchEvent(new Event("visibilitychange"));
}

function showChat() {
	const $chat = document.createElement("div");
	$chat.className = "ai-chat";
	$chat.getClientRects = () => [{}];
	const $sidebar = document.createElement("div");
	$sidebar.id = "sidebar";
	$sidebar.append($chat);
	document.body.append($sidebar);
	sidebar.show();
}

describe("Android", () => {
	it("hears nothing of a short task while Kite is on screen", () => {
		agentStatus.begin(stop);
		vi.advanceTimersByTime(2000);
		agentStatus.end("done", "Fixed");
		vi.advanceTimersByTime(5000);
		expect(native.calls).toEqual([]);
	});

	it("keeps Kite alive for a longer task and for one that is left alone", () => {
		agentStatus.begin(stop);
		vi.advanceTimersByTime(3000);
		agentStatus.work("Run npm test");
		agentStatus.end("done", "Fixed");
		expect(native.calls).toEqual([
			["start", "Thinking"],
			["say", "Run npm test", false],
			["stop"],
		]);

		native.calls = [];
		agentStatus.begin(stop);
		leave(true);
		expect(native.calls[0]).toEqual(["start", "Thinking"]);
		expect(native.calls.filter(([name]) => name === "start")).toHaveLength(1);
	});

	it("asks and answers while Kite is not on screen", () => {
		const decide = vi.fn();
		agentStatus.begin(stop);
		leave(true);
		agentStatus.ask("Run npm install", ["deny", "allow"], decide);
		const asked = native.calls.find(([name]) => name === "ask");
		const [, question] = asked;
		expect(asked.slice(2)).toEqual([
			"The agent needs your OK",
			"Run npm install",
			["deny", "allow"],
		]);
		// The phone may sleep until the answer.
		expect(native.calls).toContainEqual(["say", "Run npm install", true]);

		native.answer({ choice: "allow", question: "q0" });
		expect(decide).not.toHaveBeenCalled();
		native.answer({ choice: "allow", question });
		expect(decide).toHaveBeenCalledExactlyOnceWith("allow");
	});

	it("does not offer to allow what can do harm", () => {
		agentStatus.begin(stop);
		leave(true);
		const decide = vi.fn();
		agentStatus.ask("Run rm -rf shop", ["deny"], decide);
		const asked = native.calls.find(([name]) => name === "ask");
		expect(asked.at(-1)).toEqual(["deny"]);
		native.answer({ choice: "allow", question: asked[1] });
		expect(decide).not.toHaveBeenCalled();
		native.answer({ choice: "deny", question: asked[1] });
		expect(decide).toHaveBeenCalledExactlyOnceWith("deny");
	});

	it("gets a question that was open when Kite was left, and takes it back", () => {
		agentStatus.begin(stop);
		agentStatus.ask("Run npm install", ["deny", "allow"], vi.fn());
		expect(native.calls).toEqual([]);
		leave(true);
		expect(native.calls.map(([name]) => name)).toContain("ask");
		leave(false);
		expect(native.calls.at(-1)).toEqual(["withdraw"]);
	});

	it("tells the result, and nothing after Stop", () => {
		agentStatus.begin(stop);
		leave(true);
		agentStatus.end("done", "Your shop is ready. ".repeat(40));
		const [, title, text] = native.calls.at(-1);
		expect(title).toBe("The agent is done");
		expect(text.length).toBeLessThan(410);

		native.calls = [];
		agentStatus.begin(stop);
		document.dispatchEvent(new Event("pause"));
		native.answer({ choice: "stop", question: "" });
		expect(stop).toHaveBeenCalledOnce();
		agentStatus.end("idle");
		expect(native.calls.map(([name]) => name)).not.toContain("tell");
	});
});

describe("Kite, while the chat is closed", () => {
	it("marks the menu while the agent works and asks over the editor", () => {
		agentStatus.begin(stop);
		expect(mark()).toBe("working");
		expect(bar()).toBe(null);
		agentStatus.ask("Run npm install", ["deny", "allow"], vi.fn());
		expect(mark()).toBe("asking");
		expect(bar().textContent).toContain("The agent needs your OK");
		expect(bar().textContent).toContain("Run npm install");
		vi.advanceTimersByTime(60_000);
		expect(bar()).not.toBe(null);
		bar().querySelector(".agent-bar-open").click();
		expect(openChat).toHaveBeenCalledOnce();
		agentStatus.work("Run npm install");
		expect(bar()).toBe(null);
	});

	it("keeps only the mark of a result after some seconds", () => {
		agentStatus.begin(stop);
		agentStatus.end("done", "Fixed");
		expect(bar().textContent).toContain("Fixed");
		vi.advanceTimersByTime(8000);
		expect(bar()).toBe(null);
		expect(mark()).toBe("done");
		showChat();
		expect(mark()).toBe(undefined);
		expect(agentStatus.current.state).toBe("idle");
	});

	it("says nothing twice while the chat is open", () => {
		showChat();
		agentStatus.begin(stop);
		agentStatus.ask("Run npm install", ["deny", "allow"], vi.fn());
		expect(mark()).toBe(undefined);
		expect(bar()).toBe(null);
		agentStatus.end("failed", "No internet");
		expect(agentStatus.current.state).toBe("idle");
	});

	it("still tells Android when the chat is open but Kite is not on screen", () => {
		showChat();
		agentStatus.begin(stop);
		leave(true);
		agentStatus.end("done", "Fixed");
		expect(native.calls.at(-1)).toEqual(["tell", "The agent is done", "Fixed"]);
	});
});
