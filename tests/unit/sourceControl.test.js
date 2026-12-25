// @vitest-environment happy-dom
import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The panel and Git are real; the phone around them is not. */
const phone = vi.hoisted(() => ({
	folder: "",
	home: "",
	env: {},
	answers: [],
	alerts: [],
	terminal: [],
	closedProject: "",
	tasks: [],
}));
vi.mock("lib/alpine", () => ({
	quote: (value) => `'${String(value).replaceAll("'", `'"'"'`)}'`,
	ensureAlpine: async () => {},
	capture: (script) =>
		new Promise((resolve) => {
			const env = { ...process.env, HOME: phone.home, ...phone.env };
			const child = spawn("/bin/sh", ["-c", script], { env });
			let output = "";
			child.stdout.on("data", (data) => {
				output += data;
			});
			child.on("close", (code) => resolve({ code, output }));
		}),
}));
vi.mock("agent/workspace", () => ({
	onProjectChange: () => {},
	chooseProject: async () => {
		phone.closedProject = "";
		await refresh();
	},
	getWorkspace: async () => {
		if (phone.closedProject) {
			throw Object.assign(
				new Error(`The project "${phone.closedProject}" is closed.`),
				{ code: "project-missing" },
			);
		}
		return {
			url: `file://${phone.folder}`,
			name: "shop",
			terminalPath: phone.folder,
		};
	},
}));
const sidebar = vi.hoisted(() => ({ on: () => {}, hide: vi.fn() }));
vi.mock("components/sidebar", () => ({ default: sidebar }));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("builtins/terminalRunner", () => ({
	default: (command) => phone.terminal.push(command),
}));
vi.mock("lib/checkFiles", () => ({ default: async () => {} }));
const cloneProject = vi.hoisted(() => vi.fn());
vi.mock("git/cloneProject", () => ({ default: cloneProject }));
const openFile = vi.hoisted(() => vi.fn());
vi.mock("lib/openFile", () => ({ default: openFile }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));
vi.mock("dialogs/alert", () => ({
	default: (title, message) => phone.alerts.push(message),
}));
vi.mock("agent/projectRules", () => ({ currentRules: async () => "RULES" }));
vi.mock("ai/agentEvents", () => ({ failureText: (error) => error.message }));
vi.mock("ai/composer", () => ({ openAiSettings: vi.fn() }));
vi.mock("ai/chatPanel", () => ({
	openAgent: (task) => phone.tasks.push(task),
}));
vi.mock("ai/config", () => ({
	default: {
		isReady: () => true,
		needsModel: () => false,
		activeProvider: () => ({}),
	},
}));
vi.mock("ai/client", () => ({ default: (question) => phone.ask(question) }));
const answer = () => async () => phone.answers.shift();
vi.mock("dialogs/confirm", () => ({ default: answer() }));
vi.mock("dialogs/prompt", () => ({ default: answer() }));
vi.mock("dialogs/select", () => ({ default: answer() }));
vi.mock("components/page", () => ({
	default: () => {
		const page = document.createElement("div");
		page.className = "test-page";
		page.hide = () => page.remove();
		Object.defineProperty(page, "body", {
			set: ($body) => page.replaceChildren($body),
		});
		return page;
	},
}));

let base;
let $panel;
let refresh;
const write = (name, text) =>
	writeFileSync(path.join(phone.folder, name), text);
const git = (...args) =>
	execFileSync("git", args, {
		cwd: phone.folder,
		encoding: "utf8",
		env: { ...process.env, HOME: base },
	});
const button = (label, $in = $panel) =>
	[...$in.querySelectorAll("button")].find(
		($button) =>
			$button.textContent.trim() === label ||
			$button.getAttribute("aria-label") === label,
	);
const files = (title) =>
	[...$panel.querySelectorAll(".sc-group")]
		.filter(($group) => $group.textContent.trim().startsWith(title))
		.flatMap(($group) =>
			[...$group.querySelectorAll(".sc-name")].map(
				($name) => $name.textContent,
			),
		);
const until = (check) => vi.waitFor(check, { timeout: 5000, interval: 20 });

beforeEach(async () => {
	base = mkdtempSync(path.join(tmpdir(), "kite-sc-"));
	Object.assign(phone, {
		folder: path.join(base, "shop"),
		home: base,
		env: {},
		answers: [],
		alerts: [],
		terminal: [],
	});
	execFileSync("mkdir", [phone.folder]);
	globalThis.tag = (await import("html-tag-js")).default;
	globalThis.app = document.body;
	document.body.replaceChildren();
	window.editorManager = { files: [], on() {} };
	vi.resetModules();
	const { default: entry } = await import("sidebarApps/git");
	const [, , , initApp, , onSelected] = entry;
	refresh = onSelected;
	$panel = document.createElement("div");
	document.body.append($panel);
	initApp($panel);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe("the source control panel", () => {
	it("lets the user choose another project when the last one was closed", async () => {
		phone.closedProject = "old";
		await refresh();
		expect($panel.textContent).toContain('The project "old" is closed.');
		button("Choose project").click();
		await until(() =>
			expect($panel.textContent).toContain('"shop" is not a Git repository'),
		);
	});

	it("looks again when the project changed while it was reading", async () => {
		const reading = refresh();
		phone.closedProject = "old";
		refresh();
		await reading;
		expect($panel.textContent).toContain('The project "old" is closed.');
		phone.closedProject = "";
	});

	it("creates a repository, stages, asks who you are and commits", async () => {
		write("index.html", "<h1>hi</h1>\n");
		write("notes.txt", "later\n");
		git("config", "--global", "user.useConfigOnly", "true");
		await refresh();
		expect($panel.textContent).toContain("not a Git repository yet");
		button("Clone a repository").click();
		expect(cloneProject).toHaveBeenCalled();
		button("Create a repository").click();
		await until(() => expect(files("Changes")).toHaveLength(2));

		button("Stage: index.html").click();
		await until(() => expect(files("Staged")).toEqual(["index.html"]));
		const $commit = button("Commit 1 staged file");
		expect($commit.disabled).toBe(true);
		const $message = $panel.querySelector("textarea");
		$message.value = "First page";
		$message.dispatchEvent(new Event("input"));
		expect($commit.disabled).toBe(false);

		phone.answers = ["Sam", "sam@example.com"];
		$commit.click();
		await until(() => expect(files("Staged")).toEqual([]));
		expect(git("log", "--format=%an %s").trim()).toBe("Sam First page");
		expect(files("Changes")).toEqual(["notes.txt"]);
		await until(() => expect($message.value).toBe(""));
		expect(phone.alerts).toEqual([]);
	});

	it("stages one part of a file from its diff", async () => {
		const lines = Array.from({ length: 40 }, (_, index) => `line ${index}`);
		git("init", "-q", "-b", "main");
		git("config", "user.name", "T");
		git("config", "user.email", "t@example.com");
		write("app.js", lines.join("\n"));
		git("add", "-A");
		git("commit", "-qm", "start");
		lines[1] = "first <b>change</b>";
		lines[38] = "second change";
		write("app.js", lines.join("\n"));
		await refresh();
		$panel.querySelector(".sc-open").click();
		await until(() =>
			expect(document.querySelectorAll(".gd-part")).toHaveLength(2),
		);
		// Code is shown as text, never as HTML.
		expect(document.querySelector(".gd-code b")).toBe(null);
		expect(document.querySelector(".gd-code").textContent).toContain("<b>");
		button("Stage", document.querySelectorAll(".gd-part")[1]).click();
		await until(() => expect(files("Staged")).toEqual(["app.js"]));
		expect(git("show", ":app.js")).toContain("second change");
		expect(git("show", ":app.js")).not.toContain("first");
	});

	it("deletes nothing when Discard is not confirmed, and can undo it", async () => {
		git("init", "-q");
		write("draft.txt", "my text");
		await refresh();
		phone.answers = [false];
		button("Discard changes: draft.txt").click();
		await new Promise((resolve) => setTimeout(resolve, 100));
		const draft = path.join(phone.folder, "draft.txt");
		expect(existsSync(draft)).toBe(true);
		phone.answers = [true];
		button("Discard changes: draft.txt").click();
		await until(() => expect(button("Undo the last discard")).toBeTruthy());
		expect(existsSync(draft)).toBe(false);
		button("Undo the last discard").click();
		await until(() => expect(files("Changes")).toEqual(["draft.txt"]));
		expect(readFileSync(draft, "utf8")).toBe("my text");
	});

	it("does not call a conflict resolved while its marks are there", async () => {
		git("init", "-q", "-b", "main");
		git("config", "user.name", "T");
		git("config", "user.email", "t@example.com");
		const commit = (text) => {
			write("a.txt", text);
			git("add", "-A");
			git("commit", "-qm", "x");
		};
		commit("one\n");
		git("switch", "-qc", "other");
		commit("two\n");
		git("switch", "-q", "main");
		commit("three\n");
		expect(() => git("merge", "other")).toThrow();
		await refresh();
		expect(files("Conflicts")).toEqual(["a.txt"]);
		expect($panel.textContent).toContain("A merge is not finished");
		button("Mark as resolved: a.txt").click();
		await until(() => expect(phone.alerts[0]).toContain("a.txt"));
		expect(files("Conflicts")).toEqual(["a.txt"]);
		write("a.txt", "both\n");
		button("Mark as resolved: a.txt").click();
		await until(() => expect(files("Staged")).toEqual(["a.txt"]));
	});

	describe("two branches that changed the same line", () => {
		const commit = (text) => {
			write("a.txt", text);
			git("add", "-A");
			git("commit", "-qm", text.trim().split("\n").pop());
		};
		const row = (name) => button("a.txt, conflict")?.title === name;
		beforeEach(() => {
			git("init", "-q", "-b", "main");
			git("config", "user.name", "T");
			git("config", "user.email", "t@example.com");
			commit("top\none\n");
			git("switch", "-qc", "other");
			commit("top\nother\n");
			git("switch", "-q", "main");
			commit("top\nmain\n");
			phone.tasks = [];
			openFile.mockClear();
		});

		it("opens the file at the conflict, and ends the merge", async () => {
			expect(() => git("merge", "other")).toThrow();
			await refresh();
			expect(row("a.txt")).toBe(true);
			button("a.txt, conflict").click();
			await until(() => expect(openFile).toHaveBeenCalled());
			expect(openFile.mock.calls[0]).toEqual([
				`file://${phone.folder}/a.txt`,
				{ render: true, cursorPos: { row: 2, column: 0 } },
			]);
			expect(sidebar.hide).toHaveBeenCalled();
			button("Resolve with agent").click();
			expect(phone.tasks[0]).toContain("Resolve the merge conflicts");

			phone.answers = ["theirs"];
			button("Take one side: a.txt").click();
			await until(() => expect(files("Staged")).toEqual(["a.txt"]));
			expect($panel.textContent).toContain("Every conflict is resolved");
			// Git's own message is there already.
			expect($panel.querySelector("textarea").value).toBe(
				"Merge branch 'other'",
			);
			button("Commit 1 staged file").click();
			await until(() => expect($panel.textContent).toContain("No changes"));
			expect(git("show", "HEAD:a.txt")).toBe("top\nother\n");
			expect(git("log", "-1", "--format=%s").trim()).toBe(
				"Merge branch 'other'",
			);
			expect($panel.querySelector("textarea").value).toBe("");
		});

		it("can end a rebase", async () => {
			expect(() => git("rebase", "other")).toThrow();
			await refresh();
			expect($panel.textContent).toContain("A rebase is not finished");
			expect(button("Continue rebase").disabled).toBe(true);
			expect($panel.querySelector("textarea")).toBe(null);
			phone.answers = ["theirs"];
			button("Take one side: a.txt").click();
			await until(() => expect(button("Continue rebase").disabled).toBe(false));
			button("Continue rebase").click();
			await until(() => expect($panel.textContent).toContain("No changes"));
			expect($panel.querySelector("textarea")).not.toBe(null);
			expect(git("log", "--format=%s").trim().split("\n")).toEqual([
				"main",
				"other",
				"one",
			]);
			expect(phone.alerts).toEqual([]);
		});

		it("keeps what was typed when a merge starts and is given up", async () => {
			await refresh();
			const $message = $panel.querySelector("textarea");
			$message.value = "my words";
			expect(() => git("merge", "other")).toThrow();
			await refresh();
			expect($message.value).toBe("my words");
			$message.value = "";
			git("merge", "--abort");
			await refresh();
			expect(() => git("merge", "other")).toThrow();
			await refresh();
			expect($message.value).toBe("Merge branch 'other'");
			phone.answers = [true];
			button("Abort merge").click();
			await until(() => expect($message.value).toBe(""));
		});
	});

	it("writes the commit message from the diff, without secret files", async () => {
		git("init", "-q", "-b", "main");
		git("config", "user.name", "T");
		git("config", "user.email", "t@example.com");
		write("app.js", "one\n");
		git("add", "-A");
		git("commit", "-qm", "feat: start");
		write("app.js", "two\n");
		write("new page.html", "<p>hello</p>\n");
		write(".env", "TOKEN=do-not-send\n");
		write("big.txt", "long line\n".repeat(20_000));
		await refresh();
		const $message = $panel.querySelector("textarea");
		$message.value = "second page";
		let question;
		phone.ask = async (asked) => {
			question = asked;
			asked.onToken("", "<think>hm</think>feat: add");
			expect($message.value).toBe("feat: add");
			expect($message.readOnly).toBe(true);
			expect(button("Commit all (4)").disabled).toBe(true);
			return "<think>hm</think>```\nfeat: add a second page\n\n- app says two\n```";
		};
		button("Write the message with AI").click();
		await until(() => expect(button("Commit all (4)").disabled).toBe(false));
		expect($message.value).toBe("feat: add a second page\n\n- app says two");
		expect($message.readOnly).toBe(false);

		const { content } = question.messages[0];
		expect(content).toContain("Earlier commits:\nfeat: start");
		expect(content).toContain("new: .env");
		expect(content).not.toContain("do-not-send");
		expect(content).toContain("-one\n+two");
		expect(content).toContain("+<p>hello</p>");
		expect(content).toContain("second page");
		expect(content.length).toBeLessThan(10_000);
		expect(question.rules).toBe("RULES");

		button("Commit all (4)").click();
		await until(() => expect(files("Changes")).toEqual([]));
		expect(git("log", "-n1", "--format=%s")).toBe("feat: add a second page\n");
	});

	it("lets the agent review the changes, when there are some", async () => {
		git("init", "-q", "-b", "main");
		await refresh();
		expect(button("Review with agent")).toBeUndefined();
		write("a.txt", "in\n");
		await refresh();
		button("Review with agent").click();
		expect(phone.tasks).toEqual([expect.stringContaining("get_changes")]);
	});

	it("names only what is staged, and gives your text back when stopped", async () => {
		git("init", "-q", "-b", "main");
		write("a.txt", "in\n");
		write("b.txt", "out\n");
		git("add", "a.txt");
		await refresh();
		const $message = $panel.querySelector("textarea");
		$message.value = "mine";
		let question;
		phone.ask = (asked) => {
			question = asked;
			asked.onToken("", "Half a mess");
			return new Promise((_, reject) =>
				asked.signal.addEventListener("abort", () => reject(Error("x"))),
			);
		};
		button("Write the message with AI").click();
		await until(() => expect($message.value).toBe("Half a mess"));
		button("Stop").click();
		await until(() => expect($message.value).toBe("mine"));
		expect(button("Commit 1 staged file").disabled).toBe(false);
		expect(question.messages[0].content).toContain("+in");
		expect(question.messages[0].content).not.toContain("b.txt");
	});

	it("leaves the message box and a pressed button alone when it looks again", async () => {
		git("init", "-q");
		write("a.txt", "a\n");
		await refresh();
		const box = $panel.querySelector(".sc-message");
		const stage = button("Stage: a.txt");
		box.focus();
		await refresh();
		expect(stage.isConnected).toBe(true);
		expect(document.activeElement).toBe(box);
		write("b.txt", "b\n");
		await refresh();
		expect(files("Changes")).toEqual(["a.txt", "b.txt"]);
		expect(document.activeElement).toBe(box);
	});

	it("offers to install Git and counts files that are not saved", async () => {
		const tools = path.join(base, "bin");
		execFileSync("mkdir", [tools]);
		phone.env = { PATH: tools };
		await refresh();
		button("Install Git").click();
		expect(phone.terminal[0]).toContain("apk add git");
		phone.env = {};
		git("init", "-q");
		window.editorManager.files = [
			{ isUnsaved: true, uri: `file://${phone.folder}/a.js` },
			{ isUnsaved: true, uri: "file:///elsewhere/b.js" },
		];
		await refresh();
		expect($panel.textContent).toContain("1 open file is not saved");
	});
});
