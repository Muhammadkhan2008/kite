import fsOperation from "fileSystem";
import { projectFolder } from "agent/workspace";
import runInTerminal, { projectPathInTerminal } from "builtins/terminalRunner";
import toast from "components/toast";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import Url from "utils/Url";

const PACKAGE_PRESETS = [
	["git openssh", "Git + SSH"],
	["nodejs npm", "Node.js + npm"],
	["python3 py3-pip", "Python 3 + pip"],
	["build-base gcc g++ make cmake", "C/C++ toolchain"],
	["go", "Go"],
	["rust cargo", "Rust + Cargo"],
	["openjdk17", "Java (OpenJDK 17)"],
	["php83", "PHP 8"],
	["ruby", "Ruby"],
	["lua5.4", "Lua"],
	["sqlite", "SQLite"],
	["curl wget jq", "curl, wget, jq"],
	["vim nano htop tmux", "vim, nano, htop, tmux"],
	["__custom__", "Other package…"],
];

export const alpinePackages = {
	id: "alpine-packages",
	name: "Alpine Package Manager",
	description:
		"One-tap install of languages and tools into the Alpine Linux terminal (apk).",
	icon: "terminal",
	category: "Terminal",
	activate(ctx) {
		ctx.addCommands([
			{
				name: "apk-install",
				description: "Alpine: Install packages",
				requiresView: false,
				async exec() {
					let packages = await select("Install into Alpine", PACKAGE_PRESETS);
					if (packages === "__custom__") {
						packages = await prompt(
							"Package names (space separated)",
							"",
							"text",
						);
					}
					if (!packages || !/^[\w.+\- ]+$/.test(packages)) return;
					runInTerminal(`apk update && apk add ${packages}`, { name: "apk" });
				},
			},
			{
				name: "apk-upgrade",
				description: "Alpine: Upgrade all packages",
				requiresView: false,
				exec: () => runInTerminal("apk update && apk upgrade", { name: "apk" }),
			},
		]);
	},
};

export const projectRunner = {
	id: "project-runner",
	name: "Project Runner",
	description:
		"Detects package.json, Python, Go, Rust, Makefile projects and runs them in the terminal.",
	icon: "play_arrow",
	category: "Terminal",
	activate(ctx) {
		ctx.addCommand({
			name: "run-project",
			description: "Run project in terminal",
			requiresView: false,
			async exec() {
				const folder = projectFolder();
				if (!folder) return toast("Open a project folder first");
				if (!projectPathInTerminal()) {
					return toast("This folder is not reachable from the terminal");
				}
				const tasks = await detectTasks(folder.url);
				if (!tasks.length) return toast("No runnable project detected");
				const command =
					tasks.length === 1 ? tasks[0][0] : await select("Run", tasks);
				if (command) runInTerminal(command, { name: "run", inProject: true });
			},
		});
	},
};

export const gitQuick = {
	id: "git-quick",
	name: "Git Quick Actions",
	description:
		"Status, log, diff, add & commit, pull and push in the open project via the terminal.",
	icon: "git",
	category: "Terminal",
	activate(ctx) {
		const git = (name, description, command) => ({
			name,
			description,
			requiresView: false,
			exec: () => runInTerminal(command, { name: "git", inProject: true }),
		});
		ctx.addCommands([
			git("git-status", "Git: Status", "git status"),
			git("git-log", "Git: Log", "git log --oneline --graph -n 30"),
			git("git-diff", "Git: Diff", "git --no-pager diff --stat && git diff"),
			git("git-pull", "Git: Pull", "git pull"),
			git("git-push", "Git: Push", "git push"),
			{
				name: "git-commit-all",
				description: "Git: Commit all changes",
				requiresView: false,
				async exec() {
					const message = await prompt("Commit message", "", "text");
					if (!message) return;
					const quoted = `'${message.replace(/'/g, "'\\''")}'`;
					runInTerminal(`git add -A && git commit -m ${quoted}`, {
						name: "git",
						inProject: true,
					});
				},
			},
			{
				name: "git-clone",
				description: "Git: Clone repository",
				requiresView: false,
				async exec() {
					const url = await prompt(
						"Repository URL",
						"https://github.com/",
						"url",
					);
					if (!url || !/^(https?:\/\/|git@)[\w.@:/~+-]+$/.test(url)) return;
					runInTerminal(`cd /public 2>/dev/null || cd ~; git clone ${url}`, {
						name: "git",
					});
				},
			},
		]);
	},
};

async function detectTasks(folderUrl) {
	const tasks = [];
	const has = (name) =>
		fsOperation(Url.join(folderUrl, name))
			.exists()
			.catch(() => false);
	if (await has("package.json")) {
		try {
			const pkg = await fsOperation(
				Url.join(folderUrl, "package.json"),
			).readFile("json");
			for (const script of Object.keys(pkg.scripts || {})) {
				tasks.push([`npm run ${script}`, `npm run ${script}`]);
			}
		} catch (error) {
			console.error(error);
		}
		tasks.push(["npm install", "npm install"]);
	}
	if (await has("main.py")) tasks.push(["python3 main.py", "python3 main.py"]);
	if (await has("app.py")) tasks.push(["python3 app.py", "python3 app.py"]);
	if (await has("requirements.txt")) {
		tasks.push([
			"pip install -r requirements.txt",
			"pip install -r requirements.txt",
		]);
	}
	if (await has("index.html")) {
		tasks.push(["python3 -m http.server 8080", "Static server on :8080"]);
	}
	if (await has("go.mod")) tasks.push(["go run .", "go run ."]);
	if (await has("Cargo.toml")) tasks.push(["cargo run", "cargo run"]);
	if (await has("Makefile")) tasks.push(["make", "make"]);
	return tasks;
}
