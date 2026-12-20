import vault from "devTools/vault";
import fsOperation from "fileSystem";
import aiConfig from "ai/config";
import { ensureAlpine, quote, start, stream } from "lib/alpine";
import Url from "utils/Url";
import { KEY_ENV } from "./clis";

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
	credential,
	terminalCommand,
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

/**
 * Script that opens the CLI's own full-screen UI in the terminal panel. The
 * keys live only in that subshell.
 */
async function terminalCommand(cli, cwd) {
	await ensureAlpine();
	const envFile = await writeEnv(cli);
	return `(. ${quote(envFile)}; rm -f ${quote(envFile)}; export USE_BUILTIN_RIPGREP=0; cd ${quote(cwd || "/public")} 2>/dev/null || cd ~; ${cli.login ? `${cli.login}; ` : ""}exec ${cli.interactive})`;
}

function stop(id) {
	return Executor.BackgroundExecutor.stop(id).catch(() => {});
}

/**
 * The key the CLI will use: the active provider when the CLI supports it,
 * otherwise the first supported provider with a key.
 * @returns {{provider: string, key: string, model: string}|null}
 */
function credential(cli) {
	if (cli.token) {
		const key = vault.getToken(cli.token);
		return key ? { provider: cli.token, key, model: "" } : null;
	}
	const active = aiConfig.activeProvider().id;
	const order = cli.providers.includes(active)
		? [active, ...cli.providers.filter((id) => id !== active)]
		: cli.providers;
	const provider = order.find((id) => aiConfig.hasKey(id));
	if (!provider) return null;
	return {
		provider,
		key: aiConfig.getKey(provider),
		model: aiConfig.value?.models?.[provider] || "",
	};
}

/** What the CLI still needs: a provider id, or "token:<kind>", or null. */
function missingKey(cli) {
	if (cli.token) return vault.hasToken(cli.token) ? null : `token:${cli.token}`;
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
	await fsOperation(DATA_STORAGE).createFile(name, envLines(cli));
	return Url.join(DATA_STORAGE, name).replace(/^file:\/\//, "");
}

/** Shell lines that export the CLI's key, model and endpoint. */
export function envLines(cli) {
	let env = {};
	if (cli.env) {
		const found = credential(cli);
		if (found) env = cli.env(found.provider, found.key, found.model);
	} else {
		for (const provider of cli.providers) {
			const key = aiConfig.getKey(provider);
			for (const variable of key ? KEY_ENV[provider] || [] : []) {
				env[variable] = key;
			}
		}
	}
	return Object.entries(env)
		.map(([name, value]) => `export ${name}=${quote(value)}`)
		.join("\n")
		.concat("\n");
}
