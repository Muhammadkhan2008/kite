import vault from "devTools/vault";
import aiConfig from "ai/config";
import { getProvider } from "ai/providers";
import { capture, ensureAlpine, quote, start, stream } from "lib/alpine";
import { writePrivate } from "lib/privateFile";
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
	verify,
	install,
	uninstall,
	run,
	stop,
	missingKey,
	credential,
	terminalCommand,
	projectPath,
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
 * Installs the CLI and only reports success once its program exists and
 * answers --version.
 * @param {import("./clis").AgentCli} cli
 * @param {(line: string) => void} onLog
 */
async function install(cli, onLog) {
	await ensureAlpine();
	const bin = quote(cli.bin);
	const script = [
		"set -e",
		`echo "Installing system packages…"`,
		"apk update >/dev/null",
		`apk add --no-cache ${SYSTEM_PACKAGES}`,
		`echo "Installing ${cli.npm}…"`,
		`npm install -g --no-fund --no-audit ${cli.npm}`,
		"set +e",
		`hash -r; path=$(command -v ${bin}) || { echo "${cli.bin} was not found after installing"; exit 4; }`,
		versionCheck(cli),
		`echo "Installed: $version ($path)"`,
		"kite connect || true",
	].join("\n");
	const tail = [];
	const code = await stream(script, (line) => {
		tail.push(line);
		if (tail.length > 4) tail.shift();
		onLog(line);
	});
	if (code !== 0) {
		save(installed().filter((id) => id !== cli.id));
		throw new Error(
			`Install failed (exit code ${code}): ${tail.slice(-2).join(" ")}`,
		);
	}
	save([...new Set([...installed(), cli.id])]);
}

/**
 * Shell lines that run `<bin> --version` and exit 5 unless it exits 0 and
 * prints something. The exit status is read from the program itself, not
 * from a pipe after it.
 */
function versionCheck(cli) {
	const bin = quote(cli.bin);
	return [
		`out=$(${bin} --version 2>&1); status=$?`,
		`version=$(printf '%s\\n' "$out" | head -n 1)`,
		`if [ $status -ne 0 ] || [ -z "$(printf '%s' "$version" | tr -d '[:space:]')" ]; then echo "${cli.bin} is installed but does not start (exit $status): $version"; exit 5; fi`,
	].join("\n");
}

/**
 * Checks the program is there and starts, fixing the saved state if not.
 * @returns {Promise<boolean>}
 */
async function verify(cli) {
	if (!globalThis.Executor) return isInstalled(cli);
	try {
		const { code } = await capture(
			`command -v ${quote(cli.bin)} >/dev/null 2>&1 || exit 4\n${versionCheck(cli)}`,
		);
		const present = code === 0;
		if (present !== isInstalled(cli)) {
			save(
				present
					? [...new Set([...installed(), cli.id])]
					: installed().filter((id) => id !== cli.id),
			);
		}
		return present;
	} catch {
		return isInstalled(cli);
	}
}

/**
 * Removes the CLI. npm's own result and the program on PATH are checked
 * separately; the CLI stays listed unless both say it is gone.
 */
async function uninstall(cli, onLog) {
	const lines = [];
	const code = await stream(
		[
			`npm uninstall -g ${cli.npm}; npm_status=$?`,
			"hash -r",
			`if command -v ${quote(cli.bin)} >/dev/null 2>&1; then echo "${cli.bin} is still installed"; exit 6; fi`,
			'if [ $npm_status -ne 0 ]; then echo "npm uninstall failed (exit $npm_status)"; exit $npm_status; fi',
		].join("\n"),
		(line) => {
			lines.push(line);
			onLog(line);
		},
	);
	if (code !== 0) {
		throw new Error(
			`Could not remove ${cli.name} (exit code ${code}): ${lines.slice(-2).join(" ")}`,
		);
	}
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
		`cd ${quote(cwd || "/public")} || { echo "Could not open the project folder ${cwd || "/public"}. Nothing was run." >&2; exit 97; }`,
		connectOnce(cli),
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
	return `(. ${quote(envFile)}; rm -f ${quote(envFile)}; export USE_BUILTIN_RIPGREP=0; cd ${quote(cwd || "/public")} || { echo "Could not open ${cwd || "/public"}; nothing was started."; exit 97; }; ${connectOnce(cli)}; ${cli.login ? `${cli.login}; ` : ""}exec ${cli.interactive})`;
}

/** Gives Kite's tools to an agent that was installed before they existed. */
function connectOnce(cli) {
	const done = `"$HOME/.kite/connected-${cli.id}"`;
	return `[ -e ${done} ] || { kite connect >/dev/null 2>&1 && mkdir -p "$HOME/.kite" && : > ${done}; } || true`;
}

/** The project folder inside Alpine; refuses instead of using another one. */
function projectPath(workspace) {
	if (!workspace.terminalPath) {
		throw new Error(
			`"${workspace.name}" is not reachable from the terminal (opened with the Android folder picker). Open it from phone storage to use CLIs there.`,
		);
	}
	return workspace.terminalPath;
}

function stop(id) {
	return Executor.BackgroundExecutor.stop(id).catch(() => {});
}

/**
 * The key the CLI will use: the active provider when the CLI supports it,
 * otherwise the first supported provider with a key.
 * @returns {{provider: string, key: string, model: string, baseUrl?: string}|null}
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
		baseUrl: aiConfig.baseUrlOf(getProvider(provider)),
	};
}

/** What the CLI still needs: a provider id, or "token:<kind>", or null. */
function missingKey(cli) {
	if (cli.token) return vault.hasToken(cli.token) ? null : `token:${cli.token}`;
	return cli.isFree || cli.providers.some((id) => aiConfig.hasKey(id))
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
	return writePrivate(`kite-cli-${Date.now()}.env`, envLines(cli));
}

/** Shell lines that export the CLI's key, model and endpoint. */
export function envLines(cli) {
	let env = {};
	if (cli.env) {
		const found = credential(cli);
		if (found) {
			const { provider, key, model, baseUrl } = found;
			env = cli.env(provider, key, model, baseUrl);
		}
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
