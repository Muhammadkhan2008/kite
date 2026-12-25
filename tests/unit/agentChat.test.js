// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
vi.mock("builtins/editorUtils", () => ({
	activeView: vi.fn(),
	copyText: vi.fn(),
	insertAtCursor: vi.fn(),
}));
vi.mock("agent/tools", () => ({ getTool: () => undefined }));
/** The browser's measuring, by hand: happy-dom has no layout. */
const observers = [];
vi.stubGlobal(
	"ResizeObserver",
	class {
		constructor(callback) {
			observers.push(callback);
		}
		observe() {}
	},
);

const { default: Timeline } = await import("ai/timeline");
const { default: commandTitle } = await import("ai/commandTitle");
const { default: replay } = await import("ai/replay");

const summary = () =>
	[...all(".steps-summary")[0].children].map(words).join(" ");
const words = ($el) => $el.textContent.replace(/\s+/g, " ").trim();
let timeline;
let count;

beforeEach(() => {
	vi.useFakeTimers();
	document.body.innerHTML = "";
	observers.length = 0;
	count = 0;
	timeline = new Timeline();
	document.body.append(timeline.$el, timeline.$foot);
});
afterEach(() => vi.useRealTimers());

const all = (selector) => [...timeline.$el.querySelectorAll(selector)];

function step(name, args, result) {
	const card = timeline.toolCard({ id: `${++count}`, name, args });
	card.start(() => {});
	if (result) {
		timeline.finishToolCard(card, { content: "", isError: false, ...result });
	}
	return card;
}

describe("a command of the agent", () => {
	it("is named after what it does, not after the way into the folder", () => {
		const cd = "cd /storage/emulated/0/joker/kite";
		expect(commandTitle(`${cd} && npm install 2>&1`)).toBe("npm install 2>&1");
		expect(commandTitle(`cd "/a b" ; export CI=1 && set -e; npm test`)).toBe(
			"npm test",
		);
		expect(commandTitle("# install\ncd app\nnpm ci\nnpm start")).toBe(
			"npm ci ; npm start",
		);
		expect(commandTitle(cd)).toBe(cd);
		step("run_command", { command: `${cd} && node -v` });
		expect(all(".tool-target")[0].textContent).toBe("node -v");
	});

	it("shows its time and its newest output while it runs", async () => {
		const card = step("run_command", { command: "npm install" });
		await vi.advanceTimersByTimeAsync(5000);
		expect(all(".tool-time")[0].textContent).toBe("5 s");
		for (let line = 1; line <= 9; line++) {
			timeline.toolOutput(card, `line ${line}\n`);
		}
		expect(all(".tool-live")[0].textContent).toBe(
			"line 4\nline 5\nline 6\nline 7\nline 8\nline 9",
		);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(all(".tool-time")[0].textContent).toBe("2 min 5 s");
		timeline.finishToolCard(card, {
			content: "exit code: 0 (in /x)\nadded 5 packages",
			isError: false,
			took: 125_000,
		});
		expect(all(".tool-live")).toHaveLength(0);
		expect(all(".tool-time")[0].textContent).toBe("2 min 5 s");
		expect(vi.getTimerCount()).toBe(0);
	});

	it("says after a longer task what it took and cost, once", () => {
		const cost = { read: 1000, cached: 0, written: 50 };
		timeline.spent(cost);
		timeline.spent(cost);
		timeline.took(65_000);
		expect(all(".ai-took")[0].textContent).toBe(
			"Worked for 1 min 5 s · 2k tokens read, 100 written",
		);
		timeline.spent(cost);
		timeline.took(3000);
		expect(all(".ai-took")).toHaveLength(1);
		timeline.took(20_000);
		expect(all(".ai-took")[1].textContent).toBe("Worked for 20 s");
	});

	it("says that silence is normal, and can be stopped alone", async () => {
		const stop = vi.fn();
		const card = timeline.toolCard({
			id: "1",
			name: "run_command",
			args: { command: "apk add nodejs" },
		});
		card.start(stop);
		await vi.advanceTimersByTimeAsync(9000);
		expect(all(".tool-stop")).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(12_000);
		expect(all(".tool-live")[0].textContent).toContain("No output yet");
		all(".tool-stop")[0].click();
		expect(stop).toHaveBeenCalledOnce();
	});

	it("that failed does not look like one that worked", () => {
		const content = "exit code: 1 (in /x)\nsh: node: not found";
		const bad = step("run_command", { command: "node -v" }, { content });
		expect(bad.$el.classList.contains("failed")).toBe(true);
		expect(words(bad.$el)).toContain("exit 1");
		const good = step(
			"run_command",
			{ command: "node -v" },
			{ content: "exit code: 0 (in /x)\nv22" },
		);
		expect(good.$el.classList.contains("failed")).toBe(false);
	});
});

describe("steps that follow each other", () => {
	it("fold to one line that says what they did", () => {
		step("read_file", { path: "a.js" }, {});
		step("edit_file", { path: "a.js" }, { added: 12, removed: 3 });
		expect(all(".steps-head")[0].hidden).toBe(true);
		step("write_file", { path: "b.js" }, { added: 30, removed: 0 });
		step("search_text", { query: "x" }, {});
		step(
			"run_command",
			{ command: "npm test" },
			{ content: "exit code: 1 (in /x)\n" },
		);
		expect(all(".ai-steps")).toHaveLength(1);
		expect(all(".steps-head")[0].hidden).toBe(false);
		expect(summary()).toBe(
			"Edited 2 files · read 1 file · searched once · ran 1 command +42 −3 1 failed",
		);
		all(".steps-head")[0].click();
		expect(all(".ai-steps")[0].classList.contains("folded")).toBe(false);
	});

	it("end where the agent says something", () => {
		step("read_file", { path: "a.js" }, {});
		timeline.assistantDone("Now I change it.");
		step("edit_file", { path: "a.js" }, {});
		expect(all(".ai-steps")).toHaveLength(2);
		expect(all(".ai-steps")[0].classList.contains("live")).toBe(false);
		timeline.settle();
		expect(all(".ai-steps.live")).toHaveLength(0);
	});

	it("keep an approved question at its place, once", async () => {
		const call = { id: "9", name: "run_command", args: { command: "ls" } };
		const answer = timeline.approval(call, { risk: "command" });
		all(".approval .allow")[0].click();
		expect(await answer).toBe("allow");
		timeline.toolCard(call);
		expect(all(".tool-card")).toHaveLength(1);
		expect(all(".tool-card.running")).toHaveLength(1);
	});

	it("can be declined by Stop while the sidebar is closed", async () => {
		const stop = new AbortController();
		const call = { id: "9", name: "run_command", args: { command: "ls" } };
		const answer = timeline.approval(
			call,
			{ risk: "command" },
			{ signal: stop.signal },
		);
		timeline.$el.remove();
		stop.abort();
		expect(await answer).toBe("deny");
	});
});

describe("Android's All files access", () => {
	const shop = { name: "shop", terminalPath: "/storage/emulated/0/shop" };
	let isOn;
	beforeEach(() => {
		isOn = false;
		vi.stubGlobal("ANDROID_SDK_INT", 30);
		vi.stubGlobal("system", {
			hasGrantedStorageManager: (done) => done(String(isOn)),
			requestStorageManager: vi.fn(),
		});
	});
	const back = async () => {
		document.dispatchEvent(new Event("resume"));
		await vi.advanceTimersByTimeAsync(1);
	};

	it("goes on by itself when the user is back from the setting", async () => {
		const answer = timeline.storageAccess(shop);
		all(".storage .allow")[0].click();
		expect(system.requestStorageManager).toHaveBeenCalledOnce();
		await back();
		expect(words(all(".approval-label")[0])).toBe("Still off");
		isOn = true;
		await back();
		expect(await answer).toBe("granted");
		expect(all(".approval-actions")).toHaveLength(0);
	});

	it("can be left off, and ends with Stop", async () => {
		const first = timeline.storageAccess(shop);
		all(".storage .deny")[0].click();
		expect(await first).toBe("later");
		const stop = new AbortController();
		const second = timeline.storageAccess(shop, stop.signal);
		stop.abort();
		expect(await second).toBe("later");
	});
});

describe("the plan", () => {
	it("stays in view above the message box while the task runs", () => {
		const steps = [
			{ text: "Make the page", status: "done" },
			{ text: "Test it", status: "doing" },
		];
		timeline.plan([{ text: "Make the page", status: "doing" }]);
		step("read_file", { path: "a.js" }, {});
		timeline.plan(steps);
		expect(all(".ai-plan")).toHaveLength(1);
		const bar = () => timeline.$foot.querySelector(".ai-plan-bar");
		expect(words(bar())).toBe("1/2 Test it");
		timeline.settle();
		expect(bar()).toBe(null);
		expect(words(all(".ai-plan")[0])).toContain("Plan · 1/2");
	});
});

describe("the place in the chat", () => {
	const size = (list, { height, content }) => {
		Object.defineProperty(list, "clientHeight", {
			configurable: true,
			value: height,
		});
		Object.defineProperty(list, "scrollHeight", {
			configurable: true,
			value: content,
		});
		observers[0]();
	};
	const scroll = (list, top) => {
		list.scrollTop = top;
		list.dispatchEvent(new Event("scroll"));
	};

	it("is the newest message again after the sidebar was closed", () => {
		const list = timeline.$el;
		size(list, { height: 500, content: 3000 });
		expect(list.scrollTop).toBe(3000);
		size(list, { height: 0, content: 0 });
		// What the browser does with a list that left the page.
		list.scrollTop = 0;
		size(list, { height: 500, content: 3000 });
		expect(list.scrollTop).toBe(3000);
	});

	it("is kept for someone who reads further up", () => {
		const list = timeline.$el;
		const down = timeline.$foot.querySelector(".ai-to-end");
		size(list, { height: 500, content: 3000 });
		scroll(list, 1200);
		timeline.assistantDone("New text");
		expect(list.scrollTop).toBe(1200);
		expect(down.hidden).toBe(false);
		size(list, { height: 0, content: 0 });
		list.scrollTop = 0;
		list.dispatchEvent(new Event("scroll"));
		size(list, { height: 500, content: 3000 });
		expect(list.scrollTop).toBe(1200);
		down.click();
		expect(list.scrollTop).toBe(3000);
		expect(down.hidden).toBe(true);
	});

	it("shows the buttons that a finished answer gets", () => {
		const list = timeline.$el;
		size(list, { height: 500, content: 3000 });
		timeline.assistantDone("Done");
		Object.defineProperty(list, "scrollHeight", { value: 3035 });
		timeline.settle();
		expect(list.scrollTop).toBe(3035);
	});

	it("goes to a question that waits for an answer", () => {
		const list = timeline.$el;
		size(list, { height: 500, content: 3000 });
		scroll(list, 100);
		timeline.approval(
			{ id: "1", name: "run_command", args: { command: "ls" } },
			{ risk: "command" },
		);
		expect(list.scrollTop).toBe(3000);
	});
});

describe("an answer with code", () => {
	const CODE = "Use this:\n```js src/app.js\nrun();\n```";
	const apply = () => all(".ai-apply");

	it("can go into the project with one tap, also when it is not the last", () => {
		timeline.onApply = vi.fn();
		timeline.userBubble("How do I start it?");
		timeline.assistantDone(CODE);
		expect(apply()).toHaveLength(0);
		timeline.userBubble("Thanks");
		timeline.assistantDone("You are welcome.");
		timeline.settle();
		expect(apply()).toHaveLength(1);
		apply()[0].click();
		expect(timeline.onApply).toHaveBeenCalledWith("How do I start it?", CODE);
		expect(words(all(".ai-code-bar")[0])).toBe("app.js · src");
	});

	it("needs no button where the agent answers", () => {
		timeline.userBubble("Start it");
		timeline.assistantDone(CODE);
		timeline.settle();
		expect(apply()).toHaveLength(0);
	});
});

describe("an answer that is being written", () => {
	it("becomes the finished message, in the same place", async () => {
		timeline.draft("Hel");
		await vi.advanceTimersByTimeAsync(200);
		expect(words(all(".ai-message")[0])).toBe("Hel");
		timeline.draft("Hello");
		timeline.assistantDone("Hello you");
		await vi.advanceTimersByTimeAsync(500);
		expect(all(".ai-message")).toHaveLength(1);
		expect(words(all(".ai-message")[0])).toBe("Hello you");
	});

	it("goes away when the answer did not come to its end", async () => {
		timeline.draft("Half");
		await vi.advanceTimersByTimeAsync(200);
		timeline.dropDraft();
		await vi.advanceTimersByTimeAsync(500);
		expect(all(".ai-message")).toHaveLength(0);
	});
});

it("shows a saved chat folded, with its failed command", () => {
	const calls = ["ls", "pwd", "node -v"].map((command, index) => ({
		id: `${index}`,
		name: "run_command",
		args: { command },
	}));
	const results = calls.map(({ id }, index) => ({
		id,
		content: `exit code: ${index === 2 ? 127 : 0} (in /x)\n`,
		isError: false,
	}));
	replay(timeline, [
		{ role: "user", content: "go" },
		{ role: "assistant", content: "", toolCalls: calls },
		{ role: "tool", results },
		{ role: "assistant", content: "Done" },
	]);
	expect(summary()).toBe("Ran 3 commands 1 failed");
	expect(all(".ai-steps.live")).toHaveLength(0);
	expect(vi.getTimerCount()).toBe(0);
});
