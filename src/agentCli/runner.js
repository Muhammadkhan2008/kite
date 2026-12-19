import fsOperation from "fileSystem";
import aiConfig from "ai/config";
import Url from "utils/Url";
import { KEY_ENV, quote } from "./clis";

const STATE_KEY = "kite.agentCli.installed";
const SYSTEM_PACKAGES =
	"nodejs npm git bash ripgrep libgcc libstdc++ ca-certificates";

const listeners = new Set();

/**
 * Installs agent CLIs in Alpine and runs them in the background, streaming
 * their output. Nothing here opens a terminal tab.
 */
export default {
	installed,
	isInstalled,
	install,
	uninstall,
	run,
	stop,
	missingKey,
	onChange,
};

function installed() {
	try {
		return JSON.parse(localStorage.getItem(STATE_KEY) || "[]");
	} catch {
		return [];
	}
}

function isInstalled(cli) {
	return installed().includes(cli.id);
}

/**
 * @param {import("./clis").AgentCli} cli
 * @param {(line: string) => void} onLog
 */
async function install(cli, onLog) {
	await ensureAlpine();
	const script = [
		"set -e",
		`echo "Installing system packages…"`,
		"apk update >/dev/null",
		`apk add --no-cache ${SYSTEM_PACKAGES}`,
		`echo "Installing ${cli.npm}…"`,
		`npm install -g --no-fund --no-audit ${cli.npm}`,
		`echo "Installed: $(${cli.bin} --version 2>/dev/null | head -n 1)"`,
	].join("\n");
	const code = await stream(script, onLog);
	if (code !== 0) throw new Error(`Install failed (exit code ${code})`);
	save([...new Set([...installed(), cli.id])]);
}

async function uninstall(cli, onLog) {
	await stream(`npm uninstall -g ${cli.npm}`, onLog).catch(() => {});
	save(installed().filter((id) => id !== cli.id));
}

/**
 * Runs one message through the CLI.
 * @returns {Promise<{id: string, done: Promise<number>}>}
 */
async function run(cli, prompt, { cwd, resume, onOutput }) {
	await ensureAlpine();
	const envFile = await writeEnv(cli);
	const script = [
		`. ${quote(envFile)} && rm -f ${quote(envFile)}`,
		"export USE_BUILTIN_RIPGREP=0 TERM=dumb NO_COLOR=1 CI=1",
		`cd ${quote(cwd || "/public")} 2>/dev/null || cd ~`,
		cli.login ? `${cli.login} || true` : "",
		`${cli.command(prompt, resume)} </dev/null`,
	]
		.filter(Boolean)
		.join("\n");
	return start(script, onOutput);
}

function stop(id) {
	return Executor.BackgroundExecutor.stop(id).catch(() => {});
}

/** The first provider the CLI needs that has no key yet, if any. */
function missingKey(cli) {
	return cli.providers.some((id) => aiConfig.hasKey(id))
		? null
		: cli.providers[0];
}

function onChange(callback) {
	listeners.add(callback);
	return () => listeners.delete(callback);
}

function save(ids) {
	localStorage.setItem(STATE_KEY, JSON.stringify(ids));
	for (const listener of listeners) listener(ids);
}

/**
 * Keys go through a private file that the script deletes right away, so they
 * never show up in the process list.
 */
async function writeEnv(cli) {
	const name = `kite-cli-${Date.now()}.env`;
	const lines = cli.providers.flatMap((provider) => {
		const key = aiConfig.getKey(provider);
		if (!key) return [];
		return (KEY_ENV[provider] || []).map(
			(variable) => `export ${variable}=${quote(key)}`,
		);
	});
	await fsOperation(DATA_STORAGE).createFile(name, `${lines.join("\n")}\n`);
	return Url.join(DATA_STORAGE, name).replace(/^file:\/\//, "");
}

async function stream(script, onLog) {
	const { done } = await start(script, (text) => {
		for (const line of text.split("\n")) if (line.trim()) onLog(line);
	});
	return done;
}

async function start(script, onOutput) {
	let finish;
	const done = new Promise((resolve) => {
		finish = resolve;
	});
	const id = await Executor.BackgroundExecutor.start(
		`sh -c ${quote(`${script}\n`)}`,
		(type, data) => {
			if (type === "exit") finish(Number(data));
			else onOutput(stripAnsi(data));
		},
		true,
	);
	return { id, done };
}

async function ensureAlpine() {
	if (!globalThis.Executor) {
		throw new Error("The Alpine terminal is not available on this device");
	}
	if (!globalThis.Terminal?.isInstalled || (await Terminal.isInstalled()))
		return;
	const { default: terminalManager } = await import(
		"components/terminal/terminalManager"
	);
	const result = await terminalManager.checkAndInstallTerminal();
	if (!result.success) {
		throw new Error(result.error || "Alpine terminal is not installed");
	}
}

function stripAnsi(text) {
	return String(text).replace(
		/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007|\r/g,
		"",
	);
}
