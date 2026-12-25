// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.tag = tag;
const state = vi.hoisted(() => ({
	cloud: false,
	files: {},
	listed: 0,
	/** What one look into a folder takes, in ms. */
	slow: 0,
}));
vi.mock("ai/config", () => ({
	default: {
		value: { includeFileContext: false },
		activeProvider: () => ({ cloud: state.cloud }),
	},
}));
vi.mock("builtins/editorUtils", () => ({}));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
vi.mock("agent/workspace", async (original) => ({
	resolvePath: (await original()).resolvePath,
	getWorkspace: async () => ({ url: "file:///shop", name: "shop" }),
}));
vi.mock("utils/helpers", () => ({
	default: { getIconForFile: () => "icon", getIconForFolder: () => "icon" },
}));
vi.mock("agent/fileText", () => ({
	async readText(url) {
		if (!(url in state.files)) throw new Error("not found");
		return state.files[url];
	},
}));
vi.mock("fileSystem", () => ({
	default: (folder) => ({
		async lsDir() {
			state.listed++;
			if (state.slow) await new Promise((r) => setTimeout(r, state.slow));
			if (folder.endsWith("locked")) throw new Error("No permission");
			const names = new Map();
			for (const url of Object.keys(state.files)) {
				if (!url.startsWith(`${folder}/`)) continue;
				const [name, ...rest] = url.slice(folder.length + 1).split("/");
				names.set(name, rest.length > 0);
			}
			return [...names].map(([name, isDirectory]) => ({
				name,
				isDirectory,
				url: `${folder}/${name}`,
			}));
		},
	}),
}));

const { default: matchFiles } = await import("ai/matchFiles");
const { mentionedFiles, mentionsIn } = await import("ai/mentions");
const { sendable } = await import("ai/fileContext");
const { default: mentionList } = await import("ai/mentionList");
const { default: projectFiles } = await import("agent/projectFiles");

beforeEach(() => {
	state.cloud = false;
	state.listed = 0;
	state.slow = 0;
	state.files = {
		"file:///shop/index.html": "<h1>",
		"file:///shop/.env": "KEY=1234",
		"file:///shop/src/app.js": "start();",
		"file:///shop/src/cart/my cart.js": "cart",
		"file:///shop/node_modules/a/index.js": "a",
	};
	globalThis.editorManager = { files: [] };
});

it("lists a project from the top, without what was installed or built", async () => {
	state.files["file:///shop/locked/x"] = "";
	const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
	expect(await projectFiles("file:///shop")).toEqual([
		".env",
		"index.html",
		"locked/",
		"src/",
		"src/app.js",
		"src/cart/",
		"src/cart/my cart.js",
	]);
	expect(quiet).toHaveBeenCalledOnce();
	quiet.mockRestore();
});

it("ends early in a large project on a slow server", async () => {
	for (let i = 0; i < 400; i++) state.files[`file:///shop/f${i}/a.js`] = "";
	state.slow = 1000;
	vi.useFakeTimers();
	const listing = projectFiles("file:///shop");
	await vi.advanceTimersByTimeAsync(8000);
	const paths = await listing;
	vi.useRealTimers();
	expect(paths).toContain("f399/");
	expect(paths).toContain("f1/a.js");
	expect(state.listed).toBeLessThan(80);
});

it("puts the file that fits best first", () => {
	const paths = ["app/", "map.js", "src/", "src/app.js", "src/lib/zap.js"];
	expect(matchFiles(paths, "app")).toEqual(["app/", "src/app.js"]);
	expect(matchFiles(paths, "ap")).toEqual([
		"app/",
		"src/app.js",
		"map.js",
		"src/lib/zap.js",
	]);
	expect(matchFiles(paths, "src/")).toEqual(["src/app.js", "src/lib/zap.js"]);
	expect(matchFiles(paths, "", ["src/app.js", "gone.js"], 2)).toEqual([
		"src/app.js",
		"app/",
	]);
});

describe("a question that names files", () => {
	it("finds them in a sentence, and nothing in a mail address", () => {
		expect(
			mentionsIn('See @src/app.js, @"my cart.js" and me@home.com (@a/)!'),
		).toEqual(["src/app.js", "my cart.js"]);
		expect(mentionsIn("Is @src/app.js. or @src/app.js right?")).toEqual([
			"src/app.js",
		]);
	});

	it("brings their text, and leaves out words that are no files", async () => {
		const { text, hasSecret } = await mentionedFiles(
			"Compare @src/app.js @src/ @media @../../etc/passwd @.env",
		);
		expect(text).toContain("File (src/app.js):\n```\nstart();\n```");
		expect(text).toContain("Folder (src/):\napp.js\ncart/");
		expect(text).not.toMatch(/media|passwd/);
		expect(text).toContain("1234");
		expect(hasSecret).toBe(true);
	});

	it("never sends a secret file to Kite Cloud, also not later", async () => {
		const own = await mentionedFiles("Why @.env");
		const asked = {
			role: "user",
			prompt: "Why @.env",
			content: `Why @.env${own.text}`,
			secret: own.hasSecret,
		};
		expect(sendable([asked])[0].content).toContain("1234");
		state.cloud = true;
		expect(sendable([asked])[0].content).toBe("Why @.env");
		const { text, hasSecret } = await mentionedFiles("@.env and @src/app.js");
		expect(text).not.toContain("1234");
		expect(text).toContain("was not sent");
		expect(text).toContain("start();");
		expect(hasSecret).toBe(false);
	});
});

describe("the list while a name is typed", () => {
	let $input;
	let list;
	const onChange = vi.fn();
	const rows = () =>
		[...list.$el.querySelectorAll(".ai-mention")].map((row) =>
			row.textContent.replace(/\s+/g, " ").trim(),
		);
	const type = async (text) => {
		$input.value = text;
		$input.setSelectionRange(text.length, text.length);
		$input.dispatchEvent(new Event("input"));
		await new Promise((resolve) => setTimeout(resolve, 5));
	};
	const key = (name) => {
		const event = new KeyboardEvent("keydown", {
			key: name,
			cancelable: true,
			bubbles: true,
		});
		$input.dispatchEvent(event);
		return event;
	};

	beforeEach(() => {
		document.body.innerHTML = "";
		onChange.mockClear();
		$input = document.body.appendChild(document.createElement("textarea"));
		list = mentionList($input, onChange);
		document.body.append(list.$el, list.$button);
		$input.focus();
	});

	it("opens with @ and puts the picked file into the message", async () => {
		await type("Fix ");
		expect(list.$el.hidden).toBe(true);
		await type("Fix @app");
		expect(rows()).toEqual(["app.js src"]);
		list.$el.querySelector(".ai-mention").click();
		expect($input.value).toBe("Fix @src/app.js ");
		expect(list.$el.hidden).toBe(true);
		expect(onChange).toHaveBeenCalledOnce();
		await type("Write to me@home");
		expect(list.$el.hidden).toBe(true);
	});

	it("goes on into a folder, and quotes a name with a space", async () => {
		await type("@sr");
		list.$el.querySelector(".ai-mention").click();
		expect($input.value).toBe("@src/");
		expect(rows()).toEqual(["app.js src", "cart src", "my cart.js src/cart"]);
		await type("@my");
		key("Enter");
		expect($input.value).toBe('@"src/cart/my cart.js" ');
	});

	it("can be used with keys, and leaves them alone when closed", async () => {
		await type("@");
		expect(rows()[0]).toBe(".env");
		expect(key("ArrowDown").defaultPrevented).toBe(true);
		expect(key("Escape").defaultPrevented).toBe(true);
		expect(list.$el.hidden).toBe(true);
		expect(key("Enter").defaultPrevented).toBe(false);
		await type("@");
		key("ArrowDown");
		key("Tab");
		expect($input.value).toBe("@index.html ");
	});

	it("has a button, because @ is far away on a phone", async () => {
		await type("Fix");
		list.$button.click();
		expect($input.value).toBe("Fix @");
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(rows().length).toBeGreaterThan(3);
	});
});
