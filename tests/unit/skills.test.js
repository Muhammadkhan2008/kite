import { beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({ map: new Map() }));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		async lsDir() {
			const names = new Set();
			for (const name of files.map.keys()) {
				if (name.startsWith(`${url}/`))
					names.add(name.slice(url.length + 1).split("/")[0]);
			}
			if (!names.size) throw new Error("missing");
			return [...names].map((name) => ({
				name,
				url: `${url}/${name}`,
				isDirectory: !name.includes("."),
			}));
		},
		async readFile() {
			if (!files.map.has(url)) throw new Error("missing");
			return files.map.get(url);
		},
	}),
}));
vi.mock("agent/fileText", () => ({
	readText: async (url) => {
		if (!files.map.has(url)) throw new Error("missing");
		return files.map.get(url);
	},
}));
vi.mock("agent/placeOf", () => ({
	default: async ({ url }, name) => ({ url: `${url}/${name}` }),
}));
vi.mock("lib/kiteOpen", () => ({}));
vi.mock("lib/platform", () => ({ default: {} }));

const {
	default: skillsOf,
	builtIn,
	skillNames,
} = await import("agent/skills/index");
const { default: own } = await import("agent/skills/own");
const { default: skillTools } = await import("agent/skillTool");
const { default: commandsOf, withCommand } = await import("agent/commands");
const { default: catalogue } = await import("agent/catalogue/index");
const { default: backgroundTools } = await import("agent/backgroundTools");
const { default: screenTools } = await import("agent/screenTools");

const { default: fittingSkills, wordsOf } = await import(
	"agent/skills/fitting"
);

const workspace = { url: "file:///shop", name: "shop" };
const [useSkill, saveSkill] = skillTools;
const skill = (name, about = "For tea", text = "Boil it.") =>
	`---\nname: ${name}\ndescription: ${about}\n---\n${text}\n`;
beforeEach(() => {
	localStorage.clear();
	files.map.clear();
});

describe("Kite's own skills", () => {
	it("are complete and name only tools that exist", async () => {
		const skills = await builtIn();
		expect(skills.filter(({ icon }) => !icon)).toEqual([]);
		expect(skills.length).toBeGreaterThanOrEqual(25);
		const tools = new Set(
			[...catalogue, ...backgroundTools, ...screenTools].map(
				({ name }) => name,
			),
		);
		const areas =
			/^(git|npm|pip|docker|compose|postgres|sqlite|mysql|image|http|vm|site|html|service|nginx|github|apt|apk|csv|disk|system|kernel|bundle|env|colors|python|ssh|ports?|cron|swap|https|secrets?|background|folder|file|find|security|deploy|public|lighthouse|sitemap|venv|pytest)_[a-z_]+$/;
		for (const { name, about, text } of skills) {
			expect(name).toMatch(/^[a-z-]+$/);
			expect(about.length, name).toBeGreaterThan(20);
			expect(text.length, name).toBeGreaterThan(600);
			for (const word of text.match(/[a-z]+(_[a-z]+)+/g) || []) {
				// A condition of Docker Compose.
				if (word === "service_healthy") continue;
				if (areas.test(word)) expect(tools, `${name}: ${word}`).toContain(word);
			}
		}
	});
});

describe("skills of the user and the project", () => {
	it("come first, and one of Kite's can be replaced or switched off", async () => {
		own.save(skill("tea"));
		own.save(skill("website", "My way"));
		files.map.set(
			"file:///shop/.claude/skills/tea/SKILL.md",
			skill("tea", "The project's tea"),
		);
		files.map.set("file:///shop/.kite/skills/empty/notes.txt", "x");
		own.switchOff("seo", true);
		const skills = await skillsOf(workspace);
		const find = (name) => skills.filter((it) => it.name === name);
		expect(find("tea")).toMatchObject([
			{ from: "project", folder: ".claude/skills/tea" },
		]);
		expect(find("website")).toMatchObject([{ from: "user", about: "My way" }]);
		expect(find("seo")).toEqual([]);
		expect(skillNames(skills)).toContain("- tea: The project's tea");
		const found = { add: vi.fn() };
		const answer = await useSkill.run({ name: "tea" }, { workspace, found });
		expect(answer).toBe(
			"Boil it.\n\nIts folder is .claude/skills/tea: files it names are there.",
		);
		await expect(useSkill.run({ name: "seo" }, { workspace })).rejects.toThrow(
			/no skill "seo".*website/,
		);
	});

	it("open the ready-made tools they name", async () => {
		const found = { add: vi.fn() };
		const vm = { ...workspace, vm: { id: "1" } };
		const answer = await useSkill.run(
			{ name: "deploy-to-vm" },
			{ workspace: vm, found },
		);
		const names = found.add.mock.calls[0][0].map(({ name }) => name);
		expect(names).toEqual(
			expect.arrayContaining(["service_create", "nginx_site", "swap_make"]),
		);
		expect(answer).toMatch(/These tools are open now.*service_create/);
	});

	it("start a message with their name", async () => {
		own.save(skill("tea", "For tea", "Boil $ARGUMENTS."));
		expect((await commandsOf(workspace)).map(({ name }) => name)).toEqual(
			expect.arrayContaining(["review", "tea", "website"]),
		);
		expect(await withCommand("/tea green", workspace)).toBe("Boil green.");
	});

	it("can be written by the agent, edited and removed", async () => {
		await saveSkill.run({
			name: "My Tea",
			about: "Tea\nfor two",
			instructions: "Boil.",
		});
		expect(own.list()).toMatchObject([
			{ name: "my-tea", about: "Tea for two", text: "Boil.", from: "user" },
		]);
		own.save(skill("coffee"), "my-tea");
		expect(own.list().map(({ name }) => name)).toEqual(["coffee"]);
		own.remove("coffee");
		expect(own.list()).toEqual([]);
	});

	it.each([
		["Boil it.", /name/],
		[skill("../x"), /name/],
		["---\nname: tea\n---\nBoil", /description/],
		["---\nname: tea\ndescription: x\n---\n", /no instructions/],
	])("are refused when something is missing: %j", (text, why) => {
		expect(() => own.save(text)).toThrow(why);
	});
});

describe("the skills Kite hands over itself", () => {
	const chosen = async (prompt, vm) =>
		fittingSkills(prompt, await builtIn(), { vm }).map(({ name }) => name);

	it("fit the words of the message, the best first and not more than three", async () => {
		const task =
			"Build a website for my bakery with a home page and an admin page with a login. Run it with systemd behind nginx.";
		expect(await chosen(task, {})).toEqual([
			"website",
			"deploy-to-vm",
			"full-stack-app",
		]);
		expect(await chosen(task)).not.toContain("deploy-to-vm");
		expect(await chosen("ek website bnao")).toEqual(["website"]);
		expect(await chosen("Make two GAMES!")).toEqual(["browser-game"]);
	});

	it("are none for other messages, and a word counts only as a whole", async () => {
		expect(await chosen("What does this function do?")).toEqual([]);
		expect(await chosen("gamepad")).toEqual([]);
		expect(wordsOf(" a, b c ,")).toEqual(["a", "b c"]);
		const own = [{ name: "mine", words: ["c++ (new)"] }];
		expect(fittingSkills("use c++ (new) here", own, {})).toHaveLength(1);
	});

	it("exist for every skill of Kite", async () => {
		for (const { name, words } of await builtIn()) {
			expect(words.length, name).toBeGreaterThan(0);
		}
	});
});
