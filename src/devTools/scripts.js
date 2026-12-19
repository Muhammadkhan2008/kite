/**
 * Shell scripts for the Dev Tools page. They run in the Alpine (proot)
 * terminal. Tokens never appear here: the caller passes the path of a private
 * env file, the script sources it, deletes it, then uses the variables.
 */

export const OLLAMA_MODELS = [
	{ id: "qwen2.5-coder:1.5b", note: "Coding · 1 GB · fast on phones" },
	{ id: "qwen2.5-coder:3b", note: "Coding · 2 GB" },
	{ id: "llama3.2:1b", note: "Chat · 1.3 GB" },
	{ id: "llama3.2:3b", note: "Chat · 2 GB" },
	{ id: "deepseek-coder:1.3b", note: "Coding · 0.8 GB" },
	{ id: "gemma3:1b", note: "Chat · 0.8 GB" },
];

export const OLLAMA_URL = "http://127.0.0.1:11434/v1";

export function quote(value) {
	return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

/** Installs packages that are missing, then prints a short marker. */
export function ensurePackages(bins) {
	const parts = bins.map(
		({ bin, pkg }) => `command -v ${bin} >/dev/null || apk add ${pkg}`,
	);
	return parts.join(" && ");
}

export const POPULAR_PACKAGES = [
	["Python + pip", "python3 py3-pip"],
	["Node.js + npm", "nodejs npm"],
	["Git", "git"],
	["C/C++ (gcc, make)", "build-base"],
	["Go", "go"],
	["Rust", "rust cargo"],
	["Java (OpenJDK 21)", "openjdk21-jdk"],
	["PHP", "php83"],
	["Ruby", "ruby"],
	["Neovim", "neovim"],
	["htop", "htop"],
	["zip / unzip", "zip unzip"],
	["Run glibc programs (gcompat)", "gcompat libc6-compat"],
];

/** Installs Alpine packages or, by command name, the package that has it. */
export function installPackages(names) {
	const list = String(names || "")
		.split(/[\s,]+/)
		.filter(Boolean);
	const safe = list.every((name) => /^[\w.+][\w.+-]*$/.test(name));
	if (!list.length || !safe) return null;
	return `kite-install ${list.join(" ")}`;
}

export const github = {
	install() {
		return `${ensurePackages([
			{ bin: "git", pkg: "git" },
			{ bin: "gh", pkg: "github-cli" },
		])} && gh --version`;
	},
	login(envFile) {
		return [
			github.install(),
			`. ${quote(envFile)}; rm -f ${quote(envFile)}`,
			'printf %s "$KITE_TOKEN" | gh auth login --with-token',
			"unset KITE_TOKEN",
			"gh auth setup-git",
			"gh auth status",
		].join(" && ");
	},
	status() {
		return "gh auth status; git config --global user.name; git config --global user.email";
	},
	identity(name, email) {
		return `git config --global user.name ${quote(name)} && git config --global user.email ${quote(email)} && echo 'Git identity saved'`;
	},
	clone(repo, dir) {
		const target = dir ? ` ${quote(dir)}` : "";
		return `${github.install()} && gh repo clone ${quote(repo)}${target}`;
	},
	repos() {
		return "gh repo list --limit 30";
	},
	logout() {
		return "gh auth logout --hostname github.com";
	},
};

export const docker = {
	install() {
		return `${ensurePackages([
			{ bin: "docker", pkg: "docker-cli docker-cli-compose" },
			{ bin: "ssh", pkg: "openssh-client" },
		])} && docker --version`;
	},
	login(envFile, user) {
		return [
			docker.install(),
			`. ${quote(envFile)}; rm -f ${quote(envFile)}`,
			`printf %s "$KITE_TOKEN" | docker login -u ${quote(user)} --password-stdin`,
			"unset KITE_TOKEN",
		].join(" && ");
	},
	/** The Docker daemon cannot run inside proot, so it talks to a server. */
	useServer(server) {
		const port = server.port || 22;
		const host = `ssh://${server.user}@${server.host}${port !== 22 ? `:${port}` : ""}`;
		return [
			docker.install(),
			`mkdir -p ~/.ssh && (ssh-keygen -F ${quote(server.host)} >/dev/null || ssh-keyscan -p ${port} ${quote(server.host)} >> ~/.ssh/known_hosts)`,
			`(sed -i '/^export DOCKER_HOST=/d' ~/.profile 2>/dev/null; echo ${quote(`export DOCKER_HOST=${host}`)} >> ~/.profile)`,
			`export DOCKER_HOST=${quote(host)}`,
			"docker ps",
		].join(" && ");
	},
	local() {
		return "sed -i '/^export DOCKER_HOST=/d' ~/.profile 2>/dev/null; unset DOCKER_HOST; echo 'DOCKER_HOST removed'";
	},
};

export const ollama = {
	install() {
		return [
			"command -v ollama >/dev/null || apk add ollama || apk add ollama --repository=https://dl-cdn.alpinelinux.org/alpine/edge/community",
			"ollama --version",
		].join(" && ");
	},
	serve() {
		return `${ollama.install()} && (pgrep -x ollama >/dev/null || (OLLAMA_HOST=127.0.0.1:11434 nohup ollama serve >/tmp/ollama.log 2>&1 &)) && sleep 2 && echo 'Ollama is running on 127.0.0.1:11434'`;
	},
	pull(model) {
		return `${ollama.serve()} && ollama pull ${quote(model)} && ollama list`;
	},
	list() {
		return "ollama list";
	},
	stop() {
		return "pkill -x ollama && echo 'Ollama stopped'";
	},
};

export const ssh = {
	install() {
		return `${ensurePackages([{ bin: "ssh", pkg: "openssh-client" }])} && ssh -V`;
	},
	keygen() {
		return `${ssh.install()} && mkdir -p ~/.ssh && chmod 700 ~/.ssh && ([ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519 -C kite) && echo 'Your public key:' && cat ~/.ssh/id_ed25519.pub`;
	},
	connect(server) {
		const port = server.port && server.port !== 22 ? ` -p ${server.port}` : "";
		return `${ssh.install()} && ssh${port} ${quote(`${server.user}@${server.host}`)}`;
	},
	copyId(server) {
		const port = server.port && server.port !== 22 ? ` -p ${server.port}` : "";
		return `${ssh.keygen()} && ssh-copy-id -i ~/.ssh/id_ed25519.pub${port} ${quote(`${server.user}@${server.host}`)}`;
	},
};

/** Content of the private env file that carries one token. */
export function envFileContent(token) {
	return `export KITE_TOKEN=${quote(token)}\n`;
}

/** Accepts "owner/repo", a github.com URL or a .git URL. */
export function parseRepo(input) {
	const text = String(input || "")
		.trim()
		.replace(/\.git$/, "")
		.replace(/\/+$/, "");
	const match =
		text.match(/github\.com[/:]([\w.-]+)\/([\w.-]+)$/) ||
		text.match(/^([\w.-]+)\/([\w.-]+)$/);
	return match ? `${match[1]}/${match[2]}` : null;
}

/** Accepts "user@host", "user@host:port" or "ssh user@host -p port". */
export function parseServer(input) {
	const text = String(input || "")
		.trim()
		.replace(/^ssh\s+/, "");
	const portFlag = text.match(/-p\s*(\d+)/);
	const target = text.replace(/-p\s*\d+/, "").trim();
	const match = target.match(/^([\w.-]+)@([\w.-]+)(?::(\d+))?$/);
	if (!match) return null;
	const port = Number(portFlag?.[1] || match[3] || 22);
	if (!port || port > 65535) return null;
	return { user: match[1], host: match[2], port };
}
