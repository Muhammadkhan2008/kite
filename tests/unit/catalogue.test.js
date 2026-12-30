import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("lib/kiteOpen", () => ({ openRequestReader: () => (text) => text }));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("agent/commandTool", () => ({
	runShell: vi.fn(async (script) => script),
}));
vi.mock("agent/placeOf", () => ({
	default: vi.fn(async (_workspace, given) => {
		if (/^\/|\.\./.test(given)) throw new Error("outside the project");
		const relative = given.replace(/^\.\/?/, "") || ".";
		return { relative, isSecret: relative.endsWith(".pem") };
	}),
}));
const {
	default: catalogue,
	areas,
	findTools,
	getCatalogueTool,
} = await import("agent/catalogue/index");
const { default: findTool, FoundTools } = await import("agent/findTools");

const vm = { workspace: { vm: { id: "profile-1" }, terminalPath: null } };
const phone = { workspace: { terminalPath: "/shop" } };
/** Creates PWNED with what the shell itself can do, if it is ever read. */
const HOSTILE = "';:>PWNED;'\"$(:>PWNED)`:>PWNED`\\\n:>PWNED\n#";
const HOSTILE_NAME = "';:>PWNED;'\"$(:>PWNED)`:>PWNED`";

function hostile(tool) {
	const args = {};
	for (const [key, { type, enum: choices }] of Object.entries(
		tool.parameters.properties,
	)) {
		if (choices) args[key] = choices.at(-1);
		else if (type === "integer") args[key] = 3;
		else if (type === "boolean") args[key] = true;
		else if (type === "array") args[key] = [HOSTILE_NAME, HOSTILE_NAME];
		else args[key] = isShell(tool, key) ? "--more" : HOSTILE;
	}
	return args;
}
const isShell = (tool, key) =>
	/as in a shell|^Options like -u/.test(
		tool.parameters.properties[key].description,
	);
/** The command, with one-word values where a tool refuses more. */
function scriptOf(tool, args) {
	const copy = { ...args };
	for (let tries = 0; tries < 12; tries++) {
		try {
			return tool.commandOf(copy);
		} catch (error) {
			const key = Object.keys(copy).find((it) => error.message.startsWith(it));
			if (/one word/.test(error.message) && copy[key] !== HOSTILE_NAME) {
				copy[key] = HOSTILE_NAME;
			} else return null;
		}
	}
	return null;
}

describe("the catalogue", () => {
	it("has hundreds of tools with their own names", () => {
		expect(catalogue.length).toBeGreaterThanOrEqual(300);
		expect(new Set(catalogue.map(({ name }) => name)).size).toBe(
			catalogue.length,
		);
		for (const { name, description, parameters, risk } of catalogue) {
			expect(name).toMatch(/^[a-z][a-z0-9_]{2,40}$/);
			expect(description.length, name).toBeGreaterThan(8);
			expect(["read", "command"]).toContain(risk);
			for (const key of parameters.required || []) {
				expect(parameters.properties).toHaveProperty(key);
			}
			expect(JSON.stringify(parameters)).not.toContain("byDefault");
		}
		expect(findTool.parameters.properties.area.enum.sort()).toEqual(
			[...areas].sort(),
		);
	});

	it("makes commands that a shell can read, and no value escapes", () => {
		const dir = mkdtempSync(path.join(tmpdir(), "catalogue-"));
		const bin = path.join(dir, "bin");
		mkdirSync(bin);
		writeFileSync(path.join(bin, "stub"), "#!/bin/sh\necho 1\n");
		chmodSync(path.join(bin, "stub"), 0o755);
		const programs = new Set(
			catalogue.flatMap((tool) =>
				String(tool.commandOf(sample(tool)) || "").match(/[a-z][\w+.-]*/g),
			),
		);
		// Keep the shell's own words; the rest answers "1" and does nothing.
		for (const name of programs) {
			if (
				/^(stub|if|then|else|elif|fi|for|while|do|done|case|esac|in)$/.test(
					name,
				)
			)
				continue;
			symlinkSync("stub", path.join(bin, name));
		}
		const refused = [];
		for (const tool of catalogue) {
			const script = scriptOf(tool, hostile(tool));
			if (script === null) {
				refused.push(tool.name);
				continue;
			}
			const checked = spawnSync("/bin/sh", ["-n"], { input: script });
			expect(checked.stderr.toString(), `${tool.name}\n${script}`).toBe("");
			spawnSync("/bin/sh", ["-c", script], {
				cwd: dir,
				env: { PATH: bin, HOME: dir },
				timeout: 4000,
			});
			expect(existsSync(path.join(dir, "PWNED")), tool.name).toBe(false);
		}
		// These take no such value at all.
		expect(refused.sort()).toEqual([
			"nginx_site",
			"postgres_install",
			"secret_make",
			"supabase_query",
		]);
	}, 60_000);

	it("treats a file that looks like an option as a file", () => {
		expect(getCatalogueTool("delete_files").commandOf({ paths: ["-rf"] })).toBe(
			"rm -r -- './-rf'",
		);
		expect(() =>
			getCatalogueTool("git_switch").commandOf({ branch: "--orphan" }),
		).toThrow(/does not start with "-"/);
	});

	it("only looks inside the project without asking", async () => {
		const head = getCatalogueTool("file_head");
		expect(head.risk).toBe("read");
		await expect(head.run({ path: "/etc/passwd" }, phone)).rejects.toThrow(
			/outside/,
		);
		await expect(
			head.run({ path: "a.pem" }, { ...phone, privateFiles: true }),
		).rejects.toThrow(/secret/);
		expect(await head.run({ path: "src/a.js" }, phone)).toContain(
			"head -n '40' './src/a.js'",
		);
	});

	it("says how to get a program that is missing", async () => {
		const run = (context) =>
			getCatalogueTool("json_format")
				.run({ path: "a.json" }, context)
				.then((script) =>
					spawnSync("/bin/sh", ["-c", script], { env: { PATH: "/nowhere" } }),
				);
		const here = await run(phone);
		expect(here.status).toBe(127);
		expect(here.stdout.toString()).toContain("apk_install gets it: jq");
		expect((await run(vm)).stdout.toString()).toContain("apt_install");
	});

	it("offers each place what works there", () => {
		const names = ({ workspace }) =>
			findTools("", { workspace, most: 999 }).map(({ name }) => name);
		expect(names(phone)).toContain("apk_build");
		expect(names(phone)).not.toContain("docker_run");
		expect(names(vm)).toContain("docker_run");
		expect(names(vm)).not.toContain("apk_build");
		expect(names({ workspace: { terminalPath: null } })).toEqual([]);
	});
});

describe("find_tools", () => {
	it.each([
		["postgres list tables", "postgres_tables"],
		["resize an image", "image_resize"],
		["which program uses port 3000", "port_owner"],
		["undo last commit", "git_undo_commit"],
		["unzip archive", "zip_open"],
		["docker logs", "docker_logs"],
		["install npm package", "npm_add"],
		["create systemd service", "service_create"],
		["ssl certificate letsencrypt", "https_certificate"],
		["run pytest", "pytest_run"],
		["search and replace in files", "replace_text"],
		["pull request create", "github_pull_create"],
	])("%s", async (query, name) => {
		const found = new FoundTools();
		const text = await findTool.run({ query }, { ...vm, found });
		expect(text).toContain(`\n${name}: `);
		expect(found.list.map((tool) => tool.name)).toContain(name);
	});

	it("keeps the newest when there are too many", async () => {
		const found = new FoundTools();
		await findTool.run({ query: "", area: "git" }, { ...vm, found });
		await findTool.run({ query: "", area: "docker" }, { ...vm, found });
		expect(found.list).toHaveLength(40);
		expect(found.list.at(-1).area).toBe("docker");
		expect((await found.get("git_log", vm.workspace)).name).toBe("git_log");
		expect(await found.get("apk_build", vm.workspace)).toBe(undefined);
		expect(await found.get("nothing", vm.workspace)).toBe(undefined);
	});
});

function sample(tool) {
	return Object.fromEntries(
		Object.entries(tool.parameters.properties).map(
			([key, { type, enum: choices }]) => [
				key,
				choices?.[0] ??
					{ integer: 3, boolean: true, array: ["a"] }[type] ??
					"a",
			],
		),
	);
}
