// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import phoneEncodings from "../phoneEncodings";

globalThis.tag = tag;
const { disk, project } = vi.hoisted(() => ({
	disk: new Map(),
	project: { url: "file:///shop" },
}));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		async lsDir() {
			const names = [...disk.keys()]
				.filter((it) => it.startsWith(`${url}/`))
				.map((it) => it.slice(url.length + 1));
			if (!names.length) throw new Error("Path not found");
			return names.map((name) => ({ name, url: `${url}/${name}` }));
		},
		async readFile() {
			if (!disk.has(url)) throw new Error("Path not found");
			return new TextEncoder().encode(disk.get(url));
		},
	}),
}));
vi.mock("agent/workspace", async (original) => ({
	resolvePath: (await original()).resolvePath,
	getWorkspace: async () => project,
}));
vi.mock("lib/openFile", () => ({ default: vi.fn() }));
vi.mock("lib/checkFile", () => ({ default: vi.fn() }));
vi.mock("lib/checkFiles", () => ({ default: { quietly: async () => {} } }));
vi.mock("dialogs/alert", () => ({ default: vi.fn() }));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));
vi.mock("lib/settings", () => ({
	default: { value: { defaultFileEncoding: "UTF-8" } },
}));

await phoneEncodings();
const { default: commandsOf, withCommand } = await import("agent/commands");
const { default: commandList } = await import("ai/commandList");
const shop = { url: "file:///shop" };
const put = (path, text) => disk.set(`${shop.url}/${path}`, text);

beforeEach(() => {
	disk.clear();
	project.url = shop.url;
	globalThis.editorManager = { getFile: () => null, files: [] };
	delete globalThis.system;
});

describe("commands of a project", () => {
	it("come from the folders of other agents too, and replace Kite's", async () => {
		put(
			".claude/commands/deploy.md",
			"---\ndescription: Put it online\n---\nRun the deploy script.",
		);
		put(".cursor/commands/review.md", "Check only the CSS.");
		put(".github/prompts/release.prompt.md", "Write the notes.");
		put(".claude/commands/notes.txt", "no command");
		put(".claude/commands/empty.md", "---\ndescription: x\n---\n");
		const all = await commandsOf(shop);
		const names = all.map(({ name }) => name);
		expect(names.slice(0, 3)).toEqual(["deploy", "review", "release"]);
		expect(names).toContain("tests");
		expect(names.filter((it) => it === "review")).toHaveLength(1);
		expect(names).not.toContain("empty");
		expect(all[0]).toMatchObject({
			about: "Put it online",
			text: "Run the deploy script.",
		});
		expect(await withCommand("/review", shop)).toBe("Check only the CSS.");
	});

	it("take the words after the name", async () => {
		put(".kite/commands/move.md", "Move $1 to $2. All: $ARGUMENTS. Costs $10.");
		put(".kite/commands/look.md", "Look closely.");
		expect(await withCommand("/move a.js src/$&", shop)).toBe(
			"Move a.js to src/$&. All: a.js src/$&. Costs $10.",
		);
		expect(await withCommand("/look at the\nfooter", shop)).toBe(
			"Look closely.\n\nat the\nfooter",
		);
	});

	it("are not read through a link that leads out of it", async () => {
		put(".kite/commands/notes.md", "my key");
		vi.spyOn(console, "error").mockImplementation(() => {});
		globalThis.system = {
			realPlace: (_folder, _url, resolve) => resolve("../.ssh/id_rsa"),
		};
		expect(await withCommand("/notes", shop)).toBe("/notes");
	});
});

it("leaves every other message as it is", async () => {
	for (const text of [
		"/home/sam/x.js is wrong",
		"/unknown thing",
		"Say /review",
		"/",
		"",
	]) {
		expect(await withCommand(text, shop)).toBe(text);
	}
	expect(await withCommand("/review src/app.js", shop)).toMatch(
		/get_changes[\s\S]*\n\nsrc\/app\.js$/,
	);
});

describe("the list in the message box", () => {
	let $input;
	let list;
	beforeEach(() => {
		$input = document.createElement("textarea");
		list = commandList($input, vi.fn());
		document.body.replaceChildren($input, list.$el);
		$input.focus();
	});
	const names = () =>
		list.$el.hidden
			? []
			: [...list.$el.querySelectorAll(".name")].map((it) => it.textContent);
	async function type(text) {
		$input.value = text;
		$input.setSelectionRange(text.length, text.length);
		$input.dispatchEvent(new Event("input"));
		await new Promise((done) => setTimeout(done, 10));
	}

	it("opens with / at the start and puts the picked command there", async () => {
		put(".kite/commands/deploy.md", "Put it online.");
		await type("/");
		expect(names().slice(0, 2)).toEqual(["/deploy", "/review"]);
		await type("/te");
		expect(names()[0]).toBe("/tests");
		$input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
		expect($input.value).toBe("/tests ");
		expect(names()).toEqual([]);
	});

	it("stays closed elsewhere, after a command and in Ask", async () => {
		for (const text of ["a /", "/tests ", "/home/", "//"]) {
			await type(text);
			expect(names(), text).toEqual([]);
		}
		list.isOff = true;
		await type("/");
		expect(names()).toEqual([]);
	});

	it("offers no command of the last project in the next one", async () => {
		put(".kite/commands/deploy.md", "Put it online.");
		await type("/");
		project.url = "file:///blog";
		await type("/d");
		expect(names()).not.toContain("/deploy");
	});
});
