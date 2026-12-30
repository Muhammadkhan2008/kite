import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fakeSsh from "../helpers/fakeSsh";

vi.mock("lib/kiteOpen", () => ({ openRequestReader: () => (text) => text }));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("agent/placeOf", () => ({
	default: async (_workspace, given) => ({
		relative: given.replace(/^\.\/?/, "") || ".",
		isSecret: false,
	}),
}));
const { getCatalogueTool } = await import("agent/catalogue/index");
const { default: backgroundTools } = await import("agent/backgroundTools");
const { default: readArguments } = await import("agent/arguments");

const has = (program) => {
	try {
		execFileSync("sh", ["-c", `command -v ${program}`]);
		return true;
	} catch {
		return false;
	}
};
let home;
let folder;
beforeAll(() => {
	home = mkdtempSync(path.join(tmpdir(), "catalogue-run-"));
	folder = path.join(home, "my shop's app");
	mkdirSync(path.join(folder, "src"), { recursive: true });
	globalThis.sftp = fakeSsh({
		HOME: home,
		GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig"),
	});
	write(
		"src/app.js",
		"// TODO: price\nexport function price() {\n\treturn process.env.PRICE_KEY;\n}\n",
	);
	write("src/old name.txt", "b\na\nb\n");
	write(
		"package.json",
		'{"name":"shop","version":"1.0.0","scripts":{"test":"echo tested \\"$@\\"","build":"mkdir -p dist && cp src/app.js dist"}}',
	);
	write(
		"index.html",
		'<!DOCTYPE html>\n<html>\n<head><link rel="stylesheet" href="main.css"></head>\n<body><img src="none.png"><div><p>Hi</body></html>\n',
	);
	write("main.css", ".used { color: #FFF; }\n.never-used { color: #fff; }\n");
	write("data.csv", 'name,price\n"Tea, green",3\nCoffee,4\n');
	write("run.py", "import sys\nprint('py', sys.argv[1:])\n");
});
afterAll(() => {
	rmSync(home, { recursive: true, force: true });
	delete globalThis.sftp;
});

function write(name, text) {
	writeFileSync(path.join(folder, name), text);
}
const read = (name) => readFileSync(path.join(folder, name), "utf8");
async function run(name, args = {}) {
	const tool =
		getCatalogueTool(name) || backgroundTools.find((it) => it.name === name);
	const ready = readArguments(tool, args);
	expect(ready.problem).toBe("");
	const vm = { id: "profile-1", name: "box", folder };
	return tool.run(ready.args, { workspace: { name: "app", vm } });
}
/** Runs a tool that must succeed. */
async function ok(name, args) {
	const answer = await run(name, args);
	expect(answer, `${name}: ${answer}`).toMatch(/^exit code: 0 /);
	return answer.slice(answer.indexOf("\n") + 1);
}

describe("Tools that said yes and did something else", () => {
	it("tell sizes, lost links and how often an address is there", async () => {
		mkdirSync(path.join(folder, "odd"));
		write("odd/a.txt", "1 https://a.io/x\n2 https://a.io/x\n");
		const tree = await ok("file_tree", { path: "odd" });
		expect(tree).toMatch(/^\.\/odd\/$/m);
		expect(tree).toContain("./odd/a.txt  34 bytes");
		expect(await ok("list_links", { path: "odd" })).toMatch(
			/^ *2 https:\/\/a\.io\/x$/m,
		);
		const lost = { target: "none", link: "odd/l" };
		expect(await run("make_link", lost)).toMatch(/^exit code: 1/);
		expect(existsSync(path.join(folder, "odd/l"))).toBe(false);
	});

	it("keep files that are there, and leave nothing behind", async () => {
		await ok("tar_make", { to: "odd.tar.gz", from: ["odd"] });
		write("odd/a.txt", "mine");
		await ok("tar_open", { path: "odd.tar.gz", into: "." });
		expect(read("odd/a.txt")).toBe("mine");
		const wrong = { path: "odd/a.txt", from: "NOPE-1" };
		expect(await run("to_utf8", wrong)).toMatch(/^exit code: 1/);
		expect(read("odd/a.txt")).toBe("mine");
		expect(existsSync(path.join(folder, "odd/a.txt.utf8"))).toBe(false);
		rmSync(path.join(folder, "odd"), { recursive: true });
		rmSync(path.join(folder, "odd.tar.gz"));
	});
});

describe("Git tools", () => {
	it("work from the first commit to a merge", async () => {
		await ok("git_init");
		await ok("git_set_author", { author: "A 'B' C", email: "a@example.com" });
		expect(await ok("git_status")).toContain("?? src/");
		expect(await ok("git_add", { paths: ["src", "package.json"] })).toContain(
			"A  src/app.js",
		);
		await ok("git_unstage", { paths: ["package.json"] });
		expect(await ok("git_diff", { staged: true })).toContain("+// TODO: price");
		await ok("git_commit", { message: 'First "one"; $(date)' });
		await ok("git_commit", { message: "Everything", all: true });
		expect(await ok("git_log")).toMatch(
			/A 'B' C: Everything\n.*First "one"; \$\(date\)/,
		);
		expect(await ok("git_file_history", { path: "src/app.js" })).toContain(
			"First",
		);
		expect(await ok("git_blame", { path: "src/app.js", to: 2 })).toContain(
			"price()",
		);
		await ok("git_create_branch", { branch: "feature/x" });
		write("src/app.js", "export const price = 2;\n");
		expect(await ok("git_diff_stat")).toContain("src/app.js");
		await ok("git_stash_save", { message: "later" });
		expect(await ok("git_stash_list")).toContain("later");
		await ok("git_stash_pop");
		await ok("git_commit", { message: "Cheaper", all: true });
		expect(await ok("git_compare_branches", { branch: "feature/x" })).toMatch(
			/Cheaper[\s\S]*app\.js/,
		);
		expect(await ok("git_search_history", { code: "TODO: price" })).toContain(
			"Cheaper",
		);
		expect(await ok("git_search_commits", { query: "cheap" })).toContain(
			"Cheaper",
		);
		expect(
			await ok("git_file_at_commit", { path: "src/app.js", commit: "main" }),
		).toContain("TODO");
		await ok("git_switch", { branch: "main" });
		await ok("git_merge", { branch: "feature/x" });
		await ok("git_delete_branch", { branch: "feature/x" });
		await ok("git_tag", { tag: "v1.0.0", message: "One" });
		expect(await ok("git_tags")).toContain("v1.0.0");
		await ok("git_revert", { commit: "HEAD" });
		expect(read("src/app.js")).toContain("TODO");
		await ok("git_undo_commit");
		expect(await ok("git_status")).toContain("M  src/app.js");
		await ok("git_reset_hard");
		await ok("git_remote_set", {
			url: "https://user:tokentoken@example.com/a.git",
		});
		const remotes = await ok("git_remotes");
		expect(remotes).toContain("https://example.com/a.git");
		expect(remotes).not.toContain("tokentoken");
		expect(await ok("git_branches")).toContain("* main");
		expect(await ok("git_contributors")).toContain("A 'B' C");
		expect(await ok("git_reflog")).toContain("HEAD@{");
		expect(await ok("git_show_commit", { only_names: true })).toContain(
			"app.js",
		);
		write("junk.tmp", "x");
		expect(await ok("git_clean")).toContain("Would remove junk.tmp");
		expect(existsSync(path.join(folder, "junk.tmp"))).toBe(true);
		await ok("git_clean", { really: true });
		expect(existsSync(path.join(folder, "junk.tmp"))).toBe(false);
	});

	it("keep and use a patch, also a stop in the middle of a merge", async () => {
		write("src/app.js", "patched\n");
		await ok("git_make_patch");
		await ok("git_restore", { paths: ["src/app.js"] });
		await ok("git_apply_patch", { file: "changes.patch" });
		expect(read("src/app.js")).toBe("patched\n");
		await ok("git_commit", { message: "Mine", all: true });
		await ok("git_create_branch", { branch: "other", from: "HEAD~1" });
		write("src/app.js", "theirs\n");
		await ok("git_commit", { message: "Theirs", all: true });
		expect(await run("git_merge", { branch: "main" })).toMatch(/^exit code: 1/);
		expect(await ok("git_conflicts")).toBe("src/app.js");
		await ok("git_merge_abort");
		await ok("git_switch", { branch: "main" });
	});

	it("do not start a program the repository names", async () => {
		const git = (...args) => execFileSync("git", args, { cwd: folder });
		git("config", "core.fsmonitor", `touch '${home}/ran'; false`);
		git("config", "diff.external", `touch '${home}/ran'; false`);
		git("config", "filter.bad.clean", `touch '${home}/ran'; cat`);
		write(".gitattributes", "*.js filter=bad diff=bad\n");
		git("config", "diff.bad.textconv", `touch '${home}/ran'; cat`);
		write("src/app.js", "changed\n");
		for (const name of [
			"git_status",
			"git_diff",
			"git_diff_stat",
			"git_show_commit",
			"git_conflicts",
			"git_log",
		]) {
			await ok(name);
		}
		await ok("git_blame", { path: "src/app.js", to: 1 });
		expect(existsSync(path.join(home, "ran"))).toBe(false);
		rmSync(path.join(folder, ".gitattributes"));
	});
});

describe("File tools", () => {
	it("look around", async () => {
		expect(await ok("file_info", { paths: ["run.py"] })).toContain("bytes");
		const tree = await ok("file_tree");
		expect(tree).toContain("./src/app.js");
		expect(tree).not.toContain(".git/HEAD");
		expect(await ok("find_files", { pattern: "*.JS" })).toBe("./src/app.js");
		expect(await ok("find_recent_files")).toContain("./run.py");
		expect(await ok("find_big_files")).toMatch(/MB +\.\//);
		expect(await ok("code_size")).toMatch(/\d+ lines +\d+ files +\.js/);
		expect(await ok("folder_sizes")).toMatch(/MB +\.\/src/);
		expect(await ok("file_head", { path: "data.csv", lines: 1 })).toBe(
			"name,price",
		);
		expect(await ok("file_tail", { path: "data.csv", lines: 1 })).toBe(
			"Coffee,4",
		);
		expect(await ok("count_lines", { paths: ["data.csv"] })).toMatch(/^\s*3 /);
		expect(await ok("hex_dump", { path: "data.csv", count: 4 })).toContain(
			"6e 61 6d 65",
		);
		expect(await ok("checksum", { paths: ["run.py"] })).toMatch(
			/^[0-9a-f]{64} /,
		);
		expect(await ok("path_exists", { paths: ["src", "nope"] })).toBe(
			"folder  ./src\nmissing ./nope",
		);
	});

	it("change files and never replace one by surprise", async () => {
		await ok("make_folders", { paths: ["a/b", "-dash"] });
		await ok("copy_files", { from: ["run.py"], to: "a/copy.py" });
		expect(
			await ok("compare_files", { first: "run.py", second: "a/copy.py" }),
		).toBe("They are the same");
		expect(await ok("find_duplicates")).toMatch(
			/run\.py[\s\S]*copy\.py|copy\.py[\s\S]*run\.py/,
		);
		write("a/copy.py", "mine");
		await run("copy_files", { from: ["run.py"], to: "a/copy.py" });
		await run("move_files", { from: ["run.py"], to: "a/copy.py" });
		expect(read("a/copy.py")).toBe("mine");
		expect(read("run.py")).toContain("argv");
		await ok("copy_files", {
			from: ["run.py"],
			to: "a/copy.py",
			replace: true,
		});
		expect(read("a/copy.py")).toContain("argv");
		await ok("move_files", { from: ["a/copy.py"], to: "a/new name.py" });
		await ok("set_rights", { paths: ["a/new name.py"], mode: "755" });
		expect(
			await ok("rename_many", { path: "a", find: "new ", put: "" }),
		).toContain("->");
		expect(existsSync(path.join(folder, "a/new name.py"))).toBe(true);
		await ok("rename_many", { path: "a", find: "new ", put: "", really: true });
		await ok("make_link", { target: "a/name.py", link: "a/link" });
		rmSync(path.join(folder, "a/name.py"));
		expect(await ok("find_broken_links")).toBe("./a/link");
		await ok("delete_files", { paths: ["a", "-dash"] });
		expect(existsSync(path.join(folder, "-dash"))).toBe(false);
		write("crlf.txt", "é\r\nb\r\n");
		await ok("line_endings", { paths: ["crlf.txt"] });
		expect(read("crlf.txt")).toBe("é\nb\n");
		await ok("line_endings", { paths: ["crlf.txt"], to: "windows" });
		expect(read("crlf.txt")).toBe("é\r\nb\r\n");
		writeFileSync(path.join(folder, "latin.txt"), Buffer.from([0xe9]));
		await ok("to_utf8", { path: "latin.txt" });
		expect(read("latin.txt")).toBe("é");
		await ok("split_file", { path: "data.csv", size: "10" });
		await ok("join_files", {
			from: ["data.csv.part-aa", "data.csv.part-ab"],
			to: "joined",
		});
		expect(read("joined")).toBe(read("data.csv").slice(0, 20));
		expect(await ok("backup_folder", { path: "src/" })).toMatch(
			/^\.\/src\.backup-\d{8}/,
		);
	});
});

describe("Text tools", () => {
	it("search the code and leave secrets out", async () => {
		write(
			"src/app.js",
			"// TODO: price\nexport function price() {\n\treturn process.env.PRICE_KEY;\n}\nprice();\napp.get('/api/tea', x);\n",
		);
		const secrets = [
			".env",
			".env.local",
			".npmrc",
			"src/id_rsa",
			"src/upload.key",
			"src/service-account-shop.json",
			"src/secrets.yml",
			"keystore.properties",
			"google-services.json",
		];
		mkdirSync(path.join(folder, ".docker"));
		for (const name of [...secrets, ".docker/config.json"]) {
			write(name, "TODO: price() secretvalue\n");
		}
		for (const [name, args] of [
			["list_todos"],
			["search_pattern", { pattern: "price" }],
			["find_uses", { word: "price" }],
		]) {
			expect(await ok(name, args), name).not.toContain("secretvalue");
		}
		for (const name of [...secrets.slice(1), ".docker"]) {
			rmSync(path.join(folder, name), { recursive: true });
		}
		expect(await ok("list_todos")).toContain("src/app.js:1:");
		expect(await ok("list_functions")).toContain("function price");
		expect(await ok("find_uses", { word: "price" })).toContain("app.js:5:");
		expect(await ok("list_env_names")).toMatch(/1 PRICE_KEY/);
		expect(await ok("list_routes")).toContain("/api/tea");
		expect(
			await ok("search_pattern", {
				pattern: "^price",
				around: 1,
				files: "*.js",
			}),
		).toContain("app.js:5:price();");
		expect(await ok("count_matches", { pattern: "price" })).toContain(
			"app.js:3",
		);
		expect(
			await ok("files_without", { pattern: "TODO", files: "*.py" }),
		).toContain("run.py");
	});

	it("replace text only when asked to", async () => {
		const args = {
			find: "price()",
			put: "cost($1)&\\1",
			files: "*.js",
			path: "src",
		};
		expect(await ok("replace_text", args)).toContain("nothing changed yet: 2");
		expect(read("src/app.js")).toContain("price()");
		await ok("replace_text", { ...args, really: true });
		expect(read("src/app.js")).toContain("cost($1)&\\1;");
	});

	it("know JSON, CSV and other text", async () => {
		expect(
			await ok("json_get", { path: "package.json", filter: ".scripts.test" }),
		).toContain("echo tested");
		expect(
			await ok("json_get", { path: "package.json", filter: "env|keys" }),
		).not.toContain("HOME");
		await ok("json_set", {
			path: "package.json",
			key: ".version",
			value: '"2.0.0"',
		});
		await ok("json_format", { path: "package.json" });
		expect(read("package.json")).toContain('\n  "version": "2.0.0"');
		write("bad.json", "{,}");
		expect(
			await ok("json_check", { paths: ["package.json", "bad.json"] }),
		).toMatch(/valid .*package[\s\S]*INVALID .*bad/);
		expect(await run("json_format", { path: "bad.json" })).not.toMatch(
			/^exit code: 0/,
		);
		expect(read("bad.json")).toBe("{,}");
		expect(await ok("csv_look", { path: "data.csv" })).toMatch(
			/columns: name, price[\s\S]*rows: 2/,
		);
		await ok("csv_to_json", { path: "data.csv", to: "data.json" });
		expect(JSON.parse(read("data.json"))[0]).toEqual({
			name: "Tea, green",
			price: "3",
		});
		expect(
			await ok("sort_lines", { path: "src/old name.txt", unique: true }),
		).toBe("a\nb");
		expect(await ok("count_same_lines", { path: "src/old name.txt" })).toMatch(
			/2 b\n +1 a/,
		);
		expect(await ok("base64_encode", { value: "é\n" })).toBe("w6kK");
		expect(await ok("base64_decode", { value: "w6kK" })).toBe("é");
		expect(
			await ok("read_jwt", { token: "eyJhIjoxfQ.eyJiIjoyfQ.x" }),
		).toContain('{"b":2}');
		expect(await ok("url_encode", { value: "a b/é" })).toBe("a%20b%2F%C3%A9");
		expect(await ok("url_encode", { value: "a%20b", back: true })).toBe("a b");
		expect(await ok("convert_time", { seconds: 0 })).toBe(
			"1970-01-01 00:00:00 UTC (0)",
		);
		expect(await ok("calculate", { sum: "2**64 + 1/2" })).toBe(
			"1.8446744073709552e+19",
		);
		expect(
			await run("calculate", { sum: "__import__('os').getcwd()" }),
		).toContain("Only numbers");
		expect(await ok("xml_check", { paths: ["index.html"] })).toContain(
			"INVALID",
		);
	});
});

describe("Kite's own Python lines", () => {
	it("load no module of the project", async () => {
		const names = ["re", "csv", "json", "ast", "os", "html", "xml", "base64"];
		const files = [...names, "urllib", "fnmatch", "operator"].map(
			(name) => `${name}.py`,
		);
		for (const file of files) write(file, `open("${home}/loaded", "w")\n`);
		for (const [name, args] of [
			["csv_look", { path: "data.csv" }],
			["csv_to_json", { path: "data.csv", to: "data.json" }],
			["xml_check", { paths: ["index.html"] }],
			["read_jwt", { token: "eyJhIjoxfQ.eyJiIjoyfQ.x" }],
			["url_encode", { value: "a b" }],
			["calculate", { sum: "1+1" }],
			["replace_text", { find: "nothing like this" }],
			["rename_many", { find: "nothing like this" }],
			["html_check", { files: ["index.html"] }],
			["site_links_check"],
			["site_pages"],
			["css_unused"],
			["colors_contrast", { text: "#777", background: "#fff" }],
			["python_check", { files: ["run.py"] }],
		]) {
			await ok(name, args);
			expect(existsSync(path.join(home, "loaded")), name).toBe(false);
		}
		for (const file of files) rmSync(path.join(folder, file));
	});
});

describe("Archive tools", () => {
	it("pack and unpack", async () => {
		await ok("tar_make", { to: "s.tar.gz", from: ["src"] });
		expect(await ok("tar_list", { path: "s.tar.gz" })).toContain("src/app.js");
		await ok("tar_open", { path: "s.tar.gz", into: "out" });
		expect(existsSync(path.join(folder, "out/src/app.js"))).toBe(true);
		await ok("gzip_file", { path: "data.csv" });
		await ok("gzip_open", { path: "data.csv.gz", to: "again.csv" });
		expect(read("again.csv")).toBe(read("data.csv"));
		if (!has("zip")) return;
		await ok("zip_make", { to: "s.zip", from: ["src"], skip: "*.txt" });
		expect(await ok("zip_list", { path: "s.zip" })).not.toContain("old name");
		await ok("zip_test", { path: "s.zip" });
		await ok("zip_open", { path: "s.zip", into: "unzipped" });
		expect(existsSync(path.join(folder, "unzipped/src/app.js"))).toBe(true);
	});
});

describe("Website tools", () => {
	it("find real mistakes", async () => {
		const html = await ok("html_check", { files: ["index.html"] });
		for (const mistake of [
			"without lang",
			"without alt",
			"no title",
			"no viewport",
			"<div> is never closed",
		]) {
			expect(html).toContain(mistake);
		}
		expect(await ok("site_links_check")).toMatch(
			/index\.html -> none\.png[\s\S]*Missing: 1/,
		);
		expect(await ok("site_pages")).toContain("title: MISSING");
		expect(await ok("css_unused")).toMatch(/\.never-used/);
		expect(
			await ok("colors_contrast", { text: "#777", background: "#ffffff" }),
		).toMatch(/^4\.48:1 only for big/);
		expect(await ok("colors_used")).toContain("2 #fff");
		expect(
			await ok("sitemap_make", { address: "https://shop.example/" }),
		).toContain("<loc>https://shop.example/</loc>");
		expect(await ok("site_serve", { page: "main.css" })).toMatch(
			/200 OK[\s\S]*never-used/,
		);
		await ok("gitignore_make");
		expect(read(".gitignore")).toContain("node_modules/");
		await ok("license_make", { owner: "Some 'One'" });
		expect(read("LICENSE")).toMatch(
			/^MIT License\n\nCopyright \(c\) 20\d\d Some 'One'\n\nPermission/,
		);
	});
});

describe("Node and Python tools", () => {
	it("run what the project has", async () => {
		expect(await ok("npm_scripts")).toMatch(/test: echo tested/);
		expect(await ok("npm_test", { more: "--one 'two three'" })).toContain(
			"tested",
		);
		await ok("npm_build");
		expect(await ok("bundle_size")).toContain("app.js");
		await ok("npm_set", { key: "description", value: "Tea & more" });
		expect(JSON.parse(read("package.json")).description).toBe("Tea & more");
		await ok("npm_version", { part: "minor" });
		expect(JSON.parse(read("package.json")).version).toBe("2.1.0");
		expect(await ok("node_eval", { code: 'console.log("a" + 1)' })).toBe("a1");
		write("bad.js", "let = = 1");
		expect(await run("node_check", { files: ["bad.js"] })).toContain(
			"SyntaxError",
		);
		expect(await ok("python_run", { file: "run.py", more: "'a b' c" })).toBe(
			"py ['a b', 'c']",
		);
		expect(await ok("python_eval", { code: "print(1+1)" })).toBe("2");
		write("bad.py", "def x(:\n");
		expect(await run("python_check", { files: ["run.py", "bad.py"] })).toMatch(
			/^exit code: 1[\s\S]*ok .*run\.py[\s\S]*ERROR .*bad\.py line 1/,
		);
	}, 40_000);
});

describe("System, network and secret tools", () => {
	it("say what machine it is", async () => {
		expect(await ok("system_info")).toMatch(
			/kernel[\s\S]*CPUs: \d+[\s\S]*MemTotal/,
		);
		for (const name of [
			"cpu_info",
			"memory_info",
			"disk_space",
			"processes",
			"programs_installed",
			"env_names",
			"date_time",
			"limits",
			"network_use",
		]) {
			expect((await ok(name)).length, name).toBeGreaterThan(5);
		}
		expect(await ok("env_names")).not.toContain("=");
		expect(await ok("process_find", { word: "vitest" })).toContain("vitest");
	});

	it("tell the truth about a program and a server that are not there", async () => {
		expect(await run("process_stop", { pid: 0 })).toContain("exit code: 1");
		const gone = await run("process_stop", { pid: 4194303 });
		expect(gone).toContain("exit code: 1");
		expect(gone).not.toContain("stopped");
		const url = "http://127.0.0.1:9/";
		expect(await run("http_request", { url })).toContain("exit code: 7");
	});

	it("make a secret and never show it", async () => {
		writeFileSync(path.join(folder, ".env"), "A=1");
		const said = await ok("secret_make", { key: "JWT_SECRET" });
		const secret = /^A=1\nJWT_SECRET=([0-9a-f]{64})\n$/.exec(read(".env"))[1];
		expect(said).not.toContain(secret);
		expect(await run("secret_make", { key: "JWT_SECRET" })).toContain(
			"there already",
		);
		expect(await ok("env_file_names")).toBe("A\nJWT_SECRET");
		write("src/key.js", `const apiKey = "${"abcd".repeat(5)}";\n`);
		const scan = await ok("secrets_scan");
		expect(scan).toMatch(/src\/key\.js:1: apiKey/i);
		expect(scan).not.toContain("abcdabcd");
	});
});

describe.runIf(has("ss"))("programs in the background", () => {
	it("start, answer, show their output and stop", async () => {
		const started = await ok("background_start", {
			name: "web",
			command: "python3 -m http.server 8793 --bind 127.0.0.1",
			port: 8793,
		});
		expect(started).toContain("Port 8793 answers");
		expect(await ok("port_wait", { port: 8793, seconds: 3 })).toContain(
			"answers",
		);
		expect(
			await ok("http_request", { url: "http://127.0.0.1:8793/run.py" }),
		).toContain("200 OK");
		expect(
			await ok("http_status_many", { urls: ["http://127.0.0.1:8793/nope"] }),
		).toContain("404");
		expect(
			await ok("http_load", {
				url: "http://127.0.0.1:8793/run.py",
				requests: 20,
			}),
		).toContain("status 200: 20");
		expect(await ok("background_log", { name: "web" })).toMatch(
			/web runs[\s\S]*GET \/run\.py/,
		);
		expect(await ok("background_log")).toContain("web runs: python3");
		expect(
			await run("background_start", { name: "web", command: "true" }),
		).toContain("runs already");
		expect(
			await run("background_start", {
				name: "two",
				command: "true",
				port: 8793,
			}),
		).toContain("Port 8793 is busy");
		expect(await ok("background_stop", { name: "web" })).toBe("web stopped");
		// Ubuntu's sh has no "source".
		write("env.sh", "WORD=sourced\n");
		const command = "source ./env.sh && echo $WORD && sleep 5";
		const sourced = await ok("background_start", { name: "env", command });
		expect(sourced).toContain("sourced");
		await ok("background_stop", { name: "env" });
		expect(await run("port_wait", { port: 8793, seconds: 1 })).toMatch(
			/^exit code: 1/,
		);
		expect(
			await run("background_start", {
				name: "bad",
				command: "echo why; exit 3",
			}),
		).toMatch(/^exit code: 1[\s\S]*ended at once:\nwhy/);
	}, 40_000);
});

describe.runIf(has("convert") || has("magick"))("Picture tools", () => {
	it("make, change and measure pictures", async () => {
		await ok("image_blank", { to: "a.png", size: "300x200" });
		await ok("image_resize", { path: "a.png", to: "b.png", size: "150x150" });
		expect(await ok("image_info", { paths: ["b.png"] })).toContain("150x100");
		await ok("image_square", { path: "a.png", to: "c.png", size: 64 });
		await ok("image_convert", { path: "a.png", to: "a.jpg" });
		await ok("image_rotate", { path: "b.png", to: "d.png" });
		expect(await ok("image_info", { paths: ["d.png"] })).toContain("100x150");
		await ok("image_join", { from: ["b.png", "c.png"], to: "e.png" });
		await ok("icons_web", { path: "c.png" });
		expect(existsSync(path.join(folder, "public/favicon.ico"))).toBe(true);
		await ok("icons_android", { path: "c.png" });
		expect(
			existsSync(
				path.join(folder, "app/src/main/res/mipmap-xxhdpi/ic_launcher.png"),
			),
		).toBe(true);
	}, 40_000);
});

describe.runIf(has("sqlite3"))("SQLite tools", () => {
	it("make, fill, read and keep a database", async () => {
		const db = "shop.db";
		await ok("sqlite_run", {
			db,
			sql: "-- first\nCREATE TABLE tea(name TEXT, price INT); INSERT INTO tea VALUES ('it''s', 3)",
		});
		expect(await ok("sqlite_tables", { db })).toBe("tea  1 rows");
		expect(await ok("sqlite_schema", { db, table: "tea" })).toContain("CREATE");
		expect(
			await ok("sqlite_query", { db, sql: "SELECT * FROM tea" }),
		).toContain("it's");
		expect(await run("sqlite_query", { db, sql: "DELETE FROM tea" })).toMatch(
			/^exit code: [1-9][\s\S]*readonly/,
		);
		await ok("sqlite_import_csv", { db, csv: "data.csv", table: "goods" });
		expect(await ok("sqlite_tables", { db })).toContain("goods  2 rows");
		await ok("sqlite_backup", { db, to: "copy.db" });
		await ok("sqlite_dump", { db, to: "shop.sql" });
		await ok("sqlite_run_file", { db: "again.db", file: "shop.sql" });
		expect(await ok("sqlite_tables", { db: "again.db" })).toContain("tea  1");
		expect(await ok("sqlite_check", { db: "copy.db" })).toBe("ok");
	});
});
