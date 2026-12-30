// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { disk, state } = vi.hoisted(() => ({
	disk: new Map(),
	state: { replies: [], hold: null, choice: undefined, asked: 0, copied: [] },
}));
globalThis.tag = tag;

vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () =>
			disk.has(url) || [...disk.keys()].some((it) => it.startsWith(`${url}/`)),
		createDirectory: async () => {},
		async createFile(name, text) {
			if (state.full) throw new Error("No space left");
			disk.set(`${url}/${name}`, text);
		},
		async writeFile(text) {
			if (state.full) throw new Error("No space left");
			disk.set(url, text);
		},
		async readFile(type) {
			if (!disk.has(url)) throw new Error("not found");
			return type === "json" ? JSON.parse(disk.get(url)) : disk.get(url);
		},
		async lsDir() {
			return [...disk.keys()]
				.filter((it) => it.startsWith(`${url}/`))
				.map((it) => ({ name: it.slice(url.length + 1), url: it }));
		},
		delete: async () => void disk.delete(url),
	}),
}));
vi.mock("lib/privateFile", () => ({ privateFolder: () => "file:///private" }));
vi.mock("lib/openFolder", () => ({ default: vi.fn(), addedFolder: [] }));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("dialogs/confirm", () => ({ default: vi.fn(async () => true) }));
vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("dialogs/select", () => ({
	default: async () => {
		state.asked++;
		return state.choice;
	},
}));
vi.mock("builtins/editorUtils", () => ({
	copyText: (text) => state.copied.push(text),
}));
vi.mock("ai/config", () => ({
	default: {
		value: { permissionMode: "auto" },
		modeChanges: 0,
		providerName: () => "Relay",
		activeProvider: () => ({ name: "Test" }),
	},
}));
vi.mock("agent/adapters", () => ({
	default: vi.fn(async () => {
		const reply = state.replies.shift();
		return typeof reply === "function" ? reply() : reply;
	}),
}));
vi.mock("agent/workspace", () => ({
	getWorkspace: async () => ({ url: "file:///shop", name: "shop" }),
	projectFolder: () => ({ url: "file:///shop/" }),
	setProject: vi.fn(),
}));
vi.mock("agent/skills/index", () => ({
	default: async () => [],
	skillNames: () => "",
}));
vi.mock("agent/projectRules", () => ({
	default: async () => ({ files: [], text: "" }),
	currentRules: async () => "",
}));
vi.mock("agent/fileText", () => ({
	undoIo: () => ({
		read: async (url) => disk.get(url) ?? null,
		write: async (file, text) => void disk.set(file.url, text),
		remove: async (file) => void disk.delete(file.url),
	}),
}));
vi.mock("agent/tools", async () => {
	const { default: plan } = await import("agent/planTool");
	const write = {
		name: "write_file",
		risk: "edit",
		parameters: { type: "object", properties: {} },
		title: () => "Write",
		async run({ path, content }, { changes }) {
			const url = `file:///shop/${path}`;
			changes.record(url, path, disk.get(url) ?? null);
			disk.set(url, content);
			changes.wrote(url, content);
			return `Wrote ${path}`;
		},
	};
	const tools = [write, plan];
	return {
		default: tools,
		getTool: (name) => tools.find((t) => t.name === name),
	};
});

/** Kite after a start: new modules, the same phone. */
async function start() {
	vi.resetModules();
	const [{ default: Agent }, { default: Timeline }, events, panel, store] =
		await Promise.all([
			import("agent/agent"),
			import("ai/timeline"),
			import("ai/agentEvents"),
			import("ai/savedChats"),
			import("ai/chats"),
		]);
	const agent = new Agent();
	const askHistory = [];
	const timelines = { agent: new Timeline(), ask: new Timeline() };
	document.body.append(timelines.agent.$el, timelines.ask.$el);
	const calls = {
		continue: vi.fn(),
		question: vi.fn(),
		plan: vi.fn(),
		show: vi.fn(),
		edit: vi.fn(),
	};
	let busy = false;
	const saved = panel.default({
		agent,
		askHistory,
		timelines,
		isBusy: () => busy,
		onShow: calls.show,
		onEmpty: () => {},
		onContinue: calls.continue,
		onPlan: calls.plan,
		onQuestion: calls.question,
		onEdit: calls.edit,
	});
	document.body.append(saved.list.$el);
	await saved.restore();
	const signal = new AbortController().signal;
	const listen = () =>
		events.agentEvents(timelines.agent, signal, agent, saved.chats.agent);
	return {
		agent,
		askHistory,
		saved,
		calls,
		store: store.default,
		busy: (value) => {
			busy = value;
		},
		text: (id = "agent") => timelines[id].$el.textContent,
		$: (selector) => timelines.agent.$el.querySelector(selector),
		async task(prompt) {
			timelines.agent.userBubble(prompt);
			await agent.run(prompt, listen(), signal);
			await saved.chats.agent.flush();
		},
		listen,
		signal,
	};
}

const call = (id, name, args) => ({ id, name, args });
const write = (id, path, content) => call(id, "write_file", { path, content });
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe("chats that stay on the phone", () => {
	beforeEach(() => {
		disk.clear();
		localStorage.clear();
		document.body.innerHTML = "";
		state.full = false;
		disk.set("file:///shop/a.html", "old");
	});
	afterEach(() => vi.useRealTimers());

	async function madePage() {
		const kite = await start();
		state.replies = [
			{
				text: "I start.",
				toolCalls: [
					call("p", "update_plan", {
						steps: [{ text: "Page", status: "done" }],
					}),
					write("1", "a.html", "new"),
				],
			},
			{ text: "The page is ready.", toolCalls: [] },
		];
		await kite.task("Make the page\nwith a title");
		return kite;
	}

	it("shows the same conversation after a restart, and goes on with it", async () => {
		const before = (await madePage()).text();
		const kite = await start();
		expect(kite.text()).toBe(before);
		expect(kite.text()).toContain("The page is ready.");
		expect(kite.$(".ai-plan")).toBeTruthy();
		state.replies = [{ text: "Hello again.", toolCalls: [] }];
		await kite.task("And now?");
		expect(kite.agent.messages.map(({ role }) => role)).toEqual(
			"user assistant tool assistant user assistant".split(" "),
		);
		expect(await kite.store.list()).toHaveLength(1);
	});

	it("can still undo the agent's edits after a restart", async () => {
		await madePage();
		expect(disk.get("file:///shop/a.html")).toBe("new");
		let kite = await start();
		[...document.querySelectorAll(".ai-change-btn")]
			.findLast((it) => it.textContent.trim() === "Undo")
			.click();
		await wait();
		expect(disk.get("file:///shop/a.html")).toBe("old");
		await kite.saved.chats.agent.flush();
		kite = await start();
		expect(kite.$(".ai-change-state").textContent.trim()).toBe("Undone");
		state.replies = [{ text: "I know.", toolCalls: [] }];
		await kite.task("Go on");
		expect(kite.agent.messages.at(-2).content).toContain(
			"the user undid your changes to a.html",
		);
	});

	it("keeps the finished steps of a task that Android ended", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		let kite = await start();
		state.replies = [
			{ text: "", toolCalls: [write("1", "a.html", "new")] },
			() => new Promise(() => {}),
		];
		void kite.agent.run("Make it", kite.listen(), kite.signal);
		await vi.advanceTimersByTimeAsync(2000);
		vi.useRealTimers();
		kite = await start();
		expect(kite.text()).toContain("This task did not end");
		expect(kite.agent.canResume).toBe(true);
		expect(kite.agent.messages.at(-1).results[0].content).toBe("Wrote a.html");
		[...document.querySelectorAll(".ai-notice-action")].at(-1).click();
		expect(kite.calls.continue).toHaveBeenCalledOnce();
		state.replies = [{ text: "Done.", toolCalls: [] }];
		await kite.agent.resume(kite.listen(), kite.signal);
		expect(kite.agent.changes.files[0].before).toBe("old");
	});

	it("offers to build a plan also after a restart", async () => {
		let kite = await start();
		state.replies = [{ text: "First a.html.", toolCalls: [] }];
		await kite.agent.run("Make it", kite.listen(), kite.signal);
		kite.agent.messages.at(-1).isPlan = true;
		await kite.saved.chats.agent.flush();
		expect(kite.calls.plan).not.toHaveBeenCalled();
		kite = await start();
		expect(kite.calls.plan).toHaveBeenCalledOnce();
	});

	it("tells the model that a call it was running has an unknown end", async () => {
		const { default: Agent } = await import("agent/agent");
		const agent = new Agent();
		const messages = [
			{ role: "user", content: "Install", prompt: "Install", changes: "c" },
			{ role: "assistant", content: "", toolCalls: [call("9", "run_command")] },
		];
		agent.restore({ messages, project: "file:///shop" });
		expect(agent.messages.at(-1)).toMatchObject({
			role: "tool",
			results: [{ id: "9", isError: true }],
		});
		expect(agent.messages.at(-1).results[0].content).toMatch(/^Unknown/);
		expect(messages).toHaveLength(2);
	});

	it("starts a new chat, and opens the old one from the list", async () => {
		const kite = await madePage();
		const old = kite.saved.chats.agent.id;
		kite.saved.close("agent");
		expect(kite.text()).toBe("");
		state.replies = [{ text: "Second.", toolCalls: [] }];
		await kite.task("Another thing");
		expect(kite.saved.chats.agent.id).not.toBe(old);
		await kite.saved.list.toggle();
		const titles = () =>
			[...document.querySelectorAll(".ai-chats-title")].map(
				(it) => it.textContent,
			);
		expect(titles()).toEqual(["Another thing", "Make the page"]);
		kite.busy(true);
		document.querySelectorAll(".ai-chats-row button")[1].click();
		await wait();
		expect(kite.text()).toContain("Second.");
		kite.busy(false);
		document.querySelectorAll(".ai-chats-row button")[1].click();
		await wait(5);
		expect(kite.text()).toContain("The page is ready.");
		expect(kite.saved.chats.agent.id).toBe(old);
		expect(kite.saved.list.$el.hidden).toBe(true);
	});

	it("deletes a chat from the list and from the phone", async () => {
		const kite = await madePage();
		await kite.saved.list.toggle();
		document.querySelector(".ai-chats-row .delete_outline").click();
		await wait(10);
		expect(await kite.store.list()).toEqual([]);
		expect(
			[...disk.keys()].filter((it) => /chats\/(?!index)/.test(it)),
		).toEqual([]);
		expect(kite.text()).toBe("");
		expect((await start()).text()).toBe("");
	});

	it("brings an Ask chat back, and a question without an answer to the input", async () => {
		let kite = await start();
		kite.askHistory.push(
			{
				role: "user",
				content: "Why?\n\nCurrent file (a.js):\n…",
				prompt: "Why?",
			},
			{ role: "assistant", content: "Because." },
			{ role: "user", content: "How?\n\n…", prompt: "How?" },
		);
		await kite.saved.chats.ask.flush();
		kite = await start();
		expect(kite.text("ask")).toBe("Why?Because.");
		expect(kite.askHistory).toHaveLength(2);
		expect(kite.calls.question).toHaveBeenCalledWith("How?", undefined);
	});

	it("keeps the pictures of a chat, the newest ones when there are many", async () => {
		const picture = (letter) =>
			`data:image/jpeg;base64,${letter.repeat(1_500_000)}`;
		let kite = await start();
		for (const letter of ["A", "B", "C"]) {
			const images = [picture(letter)];
			kite.askHistory.push(
				{ role: "user", content: letter, prompt: letter, images },
				{ role: "assistant", content: "Seen." },
			);
		}
		kite.askHistory.push({
			role: "user",
			content: "And now?",
			prompt: "And now?",
			images: ["data:image/jpeg;base64,DDDD"],
		});
		await kite.saved.chats.ask.flush();
		expect(kite.askHistory[0].images).toHaveLength(1);
		kite = await start();
		expect(kite.askHistory.map(({ images }) => images?.length || 0)).toEqual([
			0, 0, 1, 0, 1, 0,
		]);
		expect(document.querySelectorAll(".ai-message.user img")).toHaveLength(2);
		expect(kite.calls.question).toHaveBeenCalledWith("And now?", [
			"data:image/jpeg;base64,DDDD",
		]);
	});

	it("keeps the newest fifty, and finds them again when the list is broken", async () => {
		let { store } = await start();
		for (let i = 0; i < 52; i++) {
			await store.save({
				id: `c${i}`,
				mode: "ask",
				title: `T${i}`,
				updated: i,
				messages: [{ role: "user", content: "x" }],
			});
		}
		expect(await store.list()).toHaveLength(50);
		expect(disk.has("file:///private/chats/c1.json")).toBe(false);
		disk.set("file:///private/chats/index.json", "[{");
		({ store } = await start());
		const list = await store.list();
		expect(list).toHaveLength(50);
		expect(list[0].title).toBe("T51");
	});

	it("goes on without saving when the phone is full", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		state.full = true;
		const kite = await madePage();
		expect(kite.text()).toContain("The page is ready.");
		expect(warn).toHaveBeenCalled();
	});

	describe("going back to an earlier message", () => {
		const a = () => disk.get("file:///shop/a.html");
		const edit = async (kite, number) => {
			const bubbles = [...document.querySelectorAll(".ai-message.user")];
			bubbles[number].querySelector(".edit").click();
			await wait();
		};

		/** Three tasks: old → one → two, and a new file. */
		async function threeTasks() {
			state.asked = 0;
			state.choice = undefined;
			const kite = await start();
			state.replies = [
				{ text: "", toolCalls: [write("1", "a.html", "one")] },
				{ text: "First done.", toolCalls: [] },
				{ text: "", toolCalls: [write("2", "a.html", "two")] },
				{ text: "Second done.", toolCalls: [] },
				{ text: "", toolCalls: [write("3", "b.html", "new file")] },
				{ text: "Third done.", toolCalls: [] },
			];
			for (const prompt of ["First", "Second", "Third"]) {
				await kite.task(prompt);
			}
			return kite;
		}

		it("puts the files back, also kept ones, and keeps the old chat", async () => {
			const kite = await threeTasks();
			const old = kite.saved.chats.agent.id;
			kite.agent.changeSets[1].keep("file:///shop/a.html");
			state.choice = "undone";
			await edit(kite, 1);
			expect(a()).toBe("one");
			expect(disk.has("file:///shop/b.html")).toBe(false);
			expect(kite.text()).toContain("First done.");
			expect(kite.text()).not.toContain("Second");
			expect(kite.calls.edit).toHaveBeenCalledWith("Second", undefined);
			expect(kite.agent.messages).toHaveLength(4);

			state.replies = [
				{ text: "", toolCalls: [write("4", "a.html", "other")] },
				{ text: "Better.", toolCalls: [] },
			];
			await kite.task("Second, but better");
			expect(a()).toBe("other");
			expect(kite.agent.messages.at(-4).content).toBe("Second, but better");
			expect(kite.saved.chats.agent.id).not.toBe(old);
			const chats = await kite.store.list();
			expect(chats).toHaveLength(2);
			expect((await kite.store.read(old)).messages).toHaveLength(12);
		});

		it("can leave the files alone, and tells the agent", async () => {
			const kite = await threeTasks();
			state.choice = "kept";
			await edit(kite, 0);
			expect(a()).toBe("two");
			expect(kite.agent.messages).toHaveLength(0);
			state.replies = [{ text: "Fine.", toolCalls: [] }];
			await kite.task("First again");
			expect(kite.agent.messages[0].content).toMatch(
				/files still hold your changes[^]*First again/,
			);
		});

		it("changes nothing when the user stays, or while a task runs", async () => {
			const kite = await threeTasks();
			await edit(kite, 1);
			expect(state.asked).toBe(1);
			kite.busy(true);
			state.choice = "undone";
			await edit(kite, 1);
			expect(state.asked).toBe(1);
			expect(a()).toBe("two");
			expect(kite.agent.messages).toHaveLength(12);
			expect(kite.calls.edit).not.toHaveBeenCalled();
		});

		it("does not write over what the user wrote since", async () => {
			const kite = await threeTasks();
			disk.set("file:///shop/a.html", "mine");
			state.choice = "undone";
			await edit(kite, 0);
			expect(a()).toBe("mine");
			expect(disk.has("file:///shop/b.html")).toBe(false);
			const { default: toast } = await import("components/toast");
			expect(toast.mock.lastCall[0]).toContain("a.html");
		});

		it("works after a restart, and asks nothing when no file changed", async () => {
			await threeTasks();
			const kite = await start();
			state.choice = "undone";
			await edit(kite, 1);
			expect(a()).toBe("one");

			const ask = await start();
			ask.agent.reset();
			state.replies = [{ text: "Hi.", toolCalls: [] }];
			state.asked = 0;
			await ask.task("Hello");
			[...document.querySelectorAll(".ai-message.user .edit")].at(-1).click();
			await wait();
			expect(state.asked).toBe(0);
			expect(ask.calls.edit).toHaveBeenCalledWith("Hello", undefined);
		});
	});

	it("copies a question and an answer as they were written", async () => {
		const kite = await start();
		state.copied = [];
		state.replies = [
			{ text: "Look.", toolCalls: [write("1", "a.html", "new")] },
			{ text: "Use **bold**.", toolCalls: [] },
		];
		await kite.task("How?");
		expect(kite.$(".ai-message.assistant .copy")).toBe(null);
		const again = await start();
		const buttons = [
			...again.$(".ai-message").parentNode.querySelectorAll(".copy"),
		];
		for (const $button of buttons) $button.click();
		expect(state.copied).toEqual(["How?", "Use **bold**."]);
	});

	describe("what the user says while the agent works", () => {
		const said = (prompt) => {
			const words = { prompt, images: [], onRead: vi.fn(), onLeft: vi.fn() };
			return words;
		};

		it("is read after the running step, in the same task", async () => {
			const kite = await start();
			const words = said("With a cart");
			state.replies = [
				() => {
					kite.agent.said.push(words);
					return { text: "", toolCalls: [write("1", "a.html", "one")] };
				},
				{ text: "", toolCalls: [write("2", "a.html", "two")] },
				{ text: "Both done.", toolCalls: [] },
			];
			await kite.task("Make it");
			expect(words.onRead).toHaveBeenCalledOnce();
			expect(kite.agent.messages.map(({ role }) => role)).toEqual(
				"user assistant tool user assistant tool assistant".split(" "),
			);
			expect(kite.agent.messages[3].content).toMatch(/^With a cart\n/);
			expect(kite.agent.changeSets).toHaveLength(1);
			const before = kite.text();
			expect(before).toContain("With a cart");

			const again = await start();
			expect(again.text()).toBe(before);
			expect(document.querySelectorAll(".ai-message.user .edit")).toHaveLength(
				2,
			);
		});

		it("is still answered when the agent was about to end", async () => {
			const kite = await start();
			state.replies = [
				() => {
					kite.agent.said.push(said("And now?"));
					return { text: "Done.", toolCalls: [] };
				},
				{ text: "Now this.", toolCalls: [] },
			];
			await kite.task("Make it");
			expect(kite.agent.messages.at(-1).content).toBe("Now this.");
			expect(kite.agent.said).toHaveLength(0);
		});

		it("can be taken back before that", async () => {
			const kite = await start();
			const { default: sayMore } = await import("ai/sayMore");
			const { default: Timeline } = await import("ai/timeline");
			const timeline = new Timeline();
			const giveBack = vi.fn();
			sayMore(kite.agent, timeline, "One", [], giveBack);
			sayMore(kite.agent, timeline, "Two", ["data:x"], giveBack);
			expect(timeline.$foot.textContent).toContain("Two");
			timeline.$foot.querySelectorAll(".ai-words button")[1].click();
			expect(giveBack).toHaveBeenCalledExactlyOnceWith("Two", ["data:x"]);
			expect(kite.agent.said.map(({ prompt }) => prompt)).toEqual(["One"]);
			expect(timeline.$foot.textContent).not.toContain("Two");
		});
	});
});
