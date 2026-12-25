import { execFileSync, spawn } from "node:child_process";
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const vault = vi.hoisted(() => ({ token: "ghp_test_token" }));
vi.mock("devTools/vault", () => ({
	default: { getToken: () => vault.token },
}));
/** Alpine is a real shell with real Git here; only proot is left out. */
vi.mock("lib/alpine", () => ({
	quote: (value) => `'${String(value).replaceAll("'", `'"'"'`)}'`,
	capture: (script) =>
		new Promise((resolve) => {
			const child = spawn("sh", ["-c", script], {
				env: { ...process.env, HOME: process.env.KITE_GIT_HOME },
			});
			let output = "";
			const read = (data) => {
				output += String(data).replace(/\r/g, "");
			};
			child.stdout.on("data", read);
			child.stderr.on("data", read);
			child.on("close", (code) => resolve({ code, output }));
		}),
}));

const { filesFor, outputOf } = await import("cloudRun/machines");
const { default: tool } = await import("agent/cloudTool");

let base;
let root;
let hub;
let asked;
let jobs;
const git = (cwd, ...args) =>
	execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		env: { ...process.env, HOME: base },
	}).trim();
const write = (name, text) => {
	mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
	writeFileSync(path.join(root, name), text);
};
const workspace = () => ({ url: "file:///x", name: "app", terminalPath: root });
const start = (args, options = {}) =>
	tool.run(
		{ machines: ["linux"], ...args },
		{ workspace: workspace(), ...options },
	);

beforeEach(() => {
	// Eight seconds between two looks at GitHub are none here.
	const { setTimeout: later } = globalThis;
	vi.stubGlobal("setTimeout", (call, time) => later(call, time / 1000));
	vault.token = "ghp_test_token";
	base = mkdtempSync(path.join(tmpdir(), "kite-cloud-"));
	root = path.join(base, "my app");
	hub = path.join(base, "hub.git");
	process.env.KITE_GIT_HOME = base;
	execFileSync("git", ["init", "-q", "--bare", hub]);
	// The address is GitHub's, the traffic stays on this disk.
	writeFileSync(
		path.join(base, ".gitconfig"),
		`[user]\nname = Test\nemail = t@example.com\n[init]\ndefaultBranch = main\n[url "${hub}"]\npushInsteadOf = https://github.com/me/app.git\n`,
	);
	mkdirSync(root);
	git(root, "init", "-q");
	write("app.js", "old\n");
	write(".github/workflows/deploy.yml", "on: push\n");
	git(root, "add", "-A");
	git(root, "commit", "-qm", "first");
	git(root, "remote", "add", "origin", "https://github.com/me/app.git");
	git(root, "push", "-qu", "origin", "main");
	// A check of the user's own before each push is not for this one.
	writeFileSync(path.join(root, ".git/hooks/pre-push"), "#!/bin/sh\nexit 1\n", {
		mode: 0o755,
	});
	asked = [];
	jobs = [{ id: 7, name: "Linux", status: "completed", conclusion: "success" }];
	vi.stubGlobal("fetch", async (url, { method, headers, redirect }) => {
		asked.push({ url, method, auth: headers.Authorization, redirect });
		const answer = (body, init) =>
			new Response(body && JSON.stringify(body), init);
		if (url.includes("/actions/runs?")) {
			return answer({
				workflow_runs: [
					{ id: 5, html_url: "https://github.com/me/app/actions/runs/5" },
				],
			});
		}
		if (url.endsWith("/jobs")) return answer({ jobs });
		if (url.endsWith("/logs")) {
			return new Response(null, {
				status: 302,
				headers: { location: "https://logs.example/7" },
			});
		}
		if (url.startsWith("https://logs.example/")) {
			return new Response(
				"2026-12-25T10:00:00.1234567Z noise\n2026-12-25T10:00:01.1Z @@KITE start\n2026-12-25T10:00:02.1Z 3 passed\n2026-12-25T10:00:03.1Z @@KITE exit 0\n",
			);
		}
		return new Response(null, { status: 204 });
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	rmSync(base, { recursive: true, force: true });
});

describe("running a command on GitHub's machines", () => {
	it("sends the project as it is now, and leaves the user's Git alone", async () => {
		write("app.js", "changed, not committed\n");
		write("new file.js", "new\n");
		write(".env", "KEY=secret\n");
		git(root, "add", "app.js");
		const before = [
			git(root, "status", "--porcelain"),
			git(root, "log", "--oneline", "--all"),
		];
		const answer = await start({ command: "npm test" });
		expect([
			git(root, "status", "--porcelain"),
			git(root, "log", "--oneline", "--all"),
		]).toEqual(before);
		expect(existsSync(path.join(root, ".git/kite-cloud-index"))).toBe(false);
		const branch = git(
			hub,
			"for-each-ref",
			"--format=%(refname:short)",
			"refs/heads/kite-cloud",
		);
		const sent = git(hub, "ls-tree", "-r", "--name-only", branch).split("\n");
		expect(sent.sort()).toEqual([
			".github/kite-cloud.sh",
			".github/workflows/kite-cloud.yml",
			"app.js",
			"new file.js",
		]);
		expect(git(hub, "show", `${branch}:app.js`)).toBe("changed, not committed");
		expect(git(hub, "log", "-1", "--format=%an %ae", branch)).toBe(
			"Kite kite@localhost",
		);
		expect(answer).toContain("== Linux: success, exit code 0\n3 passed");
		expect(answer).toContain("Not sent, they look secret: .env");
		expect(asked.at(-1)).toMatchObject({
			method: "delete",
			url: `https://api.github.com/repos/me/app/git/refs/heads/${branch}`,
		});
	});

	it("keeps commits that were not pushed on the phone", async () => {
		write("private.txt", "a mistake\n");
		git(root, "add", "-A");
		git(root, "commit", "-qm", "not pushed");
		git(root, "rm", "-q", "private.txt");
		await start({ command: "true" });
		const branch = git(
			hub,
			"for-each-ref",
			"--format=%(refname)",
			"refs/heads/kite-cloud",
		);
		expect(git(hub, "log", "--format=%s", branch)).toBe(
			"Kite cloud run\nfirst",
		);
	});

	it("does not show the token to the server that keeps the logs", async () => {
		await start({ command: "true" });
		const log = asked.find(({ url }) =>
			url.startsWith("https://logs.example/"),
		);
		expect(log.auth).toBe(undefined);
		expect(
			asked
				.filter(({ url }) => url.startsWith("https://api.github.com/"))
				.every(
					({ auth, redirect }) =>
						auth === "Bearer ghp_test_token" && redirect === "manual",
				),
		).toBe(true);
	});

	it("follows a repository that has a new name, and tells of a branch that stays", async () => {
		const answerOf = fetch;
		vi.stubGlobal("fetch", async (url, init) => {
			const old = "https://api.github.com/repos/me/app/";
			if (init.method === "delete") return new Response("{}", { status: 422 });
			if (!url.startsWith(old)) return answerOf(url, init);
			const location = url.replace(
				old,
				"https://api.github.com/repositories/9/",
			);
			return new Response("{}", { status: 301, headers: { location } });
		});
		const answer = await start({ command: "true" });
		expect(answer).toContain("exit code 0\n3 passed");
		expect(answer).toMatch(
			/did not remove the temporary branch kite-cloud\/\w+/,
		);
		const moved = asked.filter(({ url }) => url.includes("/repositories/9/"));
		expect(moved.length).toBeGreaterThan(2);
		expect(moved.every(({ auth }) => auth === "Bearer ghp_test_token")).toBe(
			true,
		);
	});

	it("gives the results it has when one machine never gets free", async () => {
		jobs.push({ id: 8, name: "Mac", status: "queued", conclusion: null });
		let now = Date.now();
		vi.spyOn(Date, "now").mockImplementation(() => (now += 60_000));
		const answer = await start({ command: "true", machines: ["linux", "mac"] });
		expect(answer).toContain("== Linux: success, exit code 0\n3 passed");
		expect(answer).toContain("== Mac: queued, the command did not end");
		expect(asked.at(-2).url).toMatch(/runs\/5\/cancel$/);
	});

	it("stops the machine and removes the branch when the user stops", async () => {
		jobs = [{ id: 7, name: "Mac", status: "in_progress", conclusion: null }];
		const stop = new AbortController();
		const progress = [];
		const running = start(
			{ command: "sleep 999", machines: ["mac"] },
			{
				signal: stop.signal,
				onOutput: (text) => {
					progress.push(text);
					if (text.startsWith("Mac")) stop.abort();
				},
			},
		);
		await expect(running).rejects.toThrow("Stopped");
		expect(progress.at(-1)).toBe("Mac: in progress\n");
		expect(
			asked
				.slice(-2)
				.map(
					({ method, url }) =>
						`${method} ${url.replace(/kite-cloud\/.*/, "kite-cloud")}`,
				),
		).toEqual([
			"post https://api.github.com/repos/me/app/actions/runs/5/cancel",
			"delete https://api.github.com/repos/me/app/git/refs/heads/kite-cloud",
		]);
	});

	it("sends nothing without a token, a GitHub project or a known machine", async () => {
		await expect(start({ command: "true", machines: ["ios"] })).rejects.toThrow(
			"Machines are: linux, windows, mac, android",
		);
		git(root, "remote", "set-url", "origin", "https://gitlab.com/me/app.git");
		await expect(start({ command: "true" })).rejects.toThrow(
			"not linked to a repository on GitHub",
		);
		vault.token = "";
		await expect(start({ command: "true" })).rejects.toThrow("no GitHub token");
		expect(asked).toEqual([]);
		expect(git(hub, "for-each-ref", "--format=%(refname)")).toBe(
			"refs/heads/main",
		);
	});

	it("runs the script in the project's folder and tells its exit code", () => {
		const command =
			'pwd # ${{ secrets.X }}\necho "it\'s" $((1 + 1)) \\n; false';
		const files = filesFor({
			machines: ["linux", "android"],
			command,
			minutes: 5,
			folder: "a b/",
		});
		expect(files[".github/workflows/kite-cloud.yml"]).not.toContain(
			"secrets.X",
		);
		mkdirSync(path.join(root, "a b"));
		writeFileSync(path.join(root, "run.sh"), files[".github/kite-cloud.sh"]);
		let log = "";
		try {
			execFileSync("bash", ["run.sh"], {
				cwd: root,
				encoding: "utf8",
				env: { ...process.env, GITHUB_WORKSPACE: root },
			});
		} catch (error) {
			expect(error.status).toBe(1);
			log = error.stdout;
		}
		expect(outputOf(log)).toEqual({
			text: `${readFileSync(path.join(root, "run.sh"), "utf8") && path.join(root, "a b")}\nit's 2 \\n`.replace(
				"\\n",
				"n",
			),
			code: 1,
		});
		expect(outputOf("2026-12-25T10:00:00.1Z no runner").code).toBe(null);
	});
});
