import { capture, ensureAlpine, start, stop, stream } from "lib/alpine";

export { OFFLINE_MODELS } from "./offlineModels";

const HOST = "http://127.0.0.1:11434";
const REPO = "https://dl-cdn.alpinelinux.org/alpine/v3.23";

let serverId = null;
let starting = null;

/**
 * Offline AI: Ollama inside Alpine. Kite installs it, keeps its server
 * running in the background and talks to it over its local HTTP API.
 */
export default {
	HOST,
	isInstalled,
	install,
	isRunning,
	ensureRunning,
	stopServer,
	freeSpace,
	models,
	pull,
	remove,
	isLocal,
};

/** True when the base URL points at this phone. */
export function isLocal(baseUrl) {
	return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(
		String(baseUrl || ""),
	);
}

async function isInstalled() {
	if (!globalThis.Executor) return false;
	try {
		const check = capture(
			"command -v ollama >/dev/null && echo yes || echo no",
		).then(({ output }) => output.includes("yes"));
		const timeout = new Promise((resolve) => setTimeout(resolve, 8000, false));
		return await Promise.race([check, timeout]);
	} catch {
		return false;
	}
}

/**
 * Installs Ollama from Alpine's newer release, which has the package. Its
 * C++ runtime comes along so the binary finds the symbols it was built with.
 * @param {(line: string) => void} onLog
 */
async function install(onLog) {
	await ensureAlpine();
	const script = [
		"set -e",
		'arch=$(uname -m); case "$arch" in aarch64|x86_64) ;; *) echo "Ollama needs a 64-bit phone (this one is $arch)"; exit 3;; esac',
		'if ! command -v ollama >/dev/null; then echo "Downloading Ollama (about 15 MB)…"',
		`apk add --no-cache --repository=${REPO}/main --repository=${REPO}/community ollama libstdc++ libgcc; fi`,
		// Alpine's build reports version 0.0.0, so name the package instead.
		'ollama --version >/dev/null 2>&1 || { echo "Ollama was installed but does not start"; exit 5; }',
		'echo "Installed: $(apk info -e -v ollama 2>/dev/null)"',
	].join("\n");
	const tail = [];
	const code = await stream(script, (line) => {
		tail.push(line);
		if (tail.length > 6) tail.shift();
		onLog(line);
	});
	if (code === 3) throw new Error("Ollama needs a 64-bit (arm64) phone");
	if (code !== 0) {
		throw new Error(
			`Ollama install failed (exit code ${code}). Last output:\n${redact(tail.join("\n"))}`,
		);
	}
}

async function isRunning() {
	try {
		const response = await fetchWithTimeout(`${HOST}/api/version`, {}, 1500);
		return response.ok;
	} catch {
		return false;
	}
}

/** Starts the server in the background unless it already answers. */
async function ensureRunning(onLog = () => {}) {
	if (await isRunning()) return true;
	starting ??= startServer(onLog).finally(() => {
		starting = null;
	});
	return starting;
}

async function startServer(onLog) {
	await ensureAlpine();
	if (!(await isInstalled())) {
		throw new Error("Ollama is not installed. Open Offline AI to set it up.");
	}
	let log = "";
	const { id, done } = await start(
		// No OLLAMA_ORIGINS: Kite's own page is allowed anyway, and any website in
		// the phone's browser could use and delete the models.
		`export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_CONTEXT_LENGTH=8192 OLLAMA_KEEP_ALIVE=10m\nexec ollama serve`,
		(text) => {
			log = `${log}${text}`.slice(-2000);
		},
	);
	serverId = id;
	let exited = null;
	done.then((code) => {
		exited = code;
		if (serverId === id) serverId = null;
	});
	onLog("Starting Ollama…");
	for (let i = 0; i < 40; i++) {
		if (await isRunning()) return true;
		if (exited !== null) break;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	const last = log.trim().split("\n").slice(-2).join(" ");
	throw new Error(`Ollama did not start${last ? `: ${last}` : ""}`);
}

/**
 * Stops the server Kite started. A server started elsewhere (for example by
 * hand in a terminal) is not Kite's to stop, so it is left running.
 * @returns {Promise<{stopped: boolean, external: boolean}>}
 */
async function stopServer() {
	if (serverId) {
		const id = serverId;
		serverId = null;
		const stopped = await stop(id);
		return { stopped, external: false };
	}
	return { stopped: false, external: await isRunning() };
}

/** Free space inside Alpine, e.g. "3.1G", or "" when unknown. */
async function freeSpace() {
	try {
		const { output } = await capture("df -h / | awk 'NR==2 {print $4}'");
		return output.trim();
	} catch {
		return "";
	}
}

function redact(text) {
	return text
		.replace(/(token|key|secret|password)=\S+/gi, "$1=…")
		.replace(/\/data\/(user\/0|data)\/[^/\s]+/g, "…");
}

/** @returns {Promise<{name: string, size?: number}[]>} downloaded models */
async function models() {
	if (!(await isRunning())) return modelsOnDisk();
	const response = await fetchWithTimeout(`${HOST}/api/tags`, {}, 4000);
	if (!response.ok) throw new Error(`Ollama: HTTP ${response.status}`);
	const data = await response.json();
	return (data.models || []).map((model) => ({
		name: model.name,
		size: model.size,
	}));
}

/** A stopped Ollama still has its models: each has one file named after it. */
async function modelsOnDisk() {
	const { output } = await capture(
		"cd ~/.ollama/models/manifests 2>/dev/null && find . -type f",
	);
	return output
		.split("\n")
		.filter((line) => line.startsWith("./"))
		.map((line) => {
			const [tag, ...parts] = line.slice(2).split("/").reverse();
			const name = parts.reverse().join("/");
			return {
				name: `${name.replace(/^registry\.ollama\.ai\/(library\/)?/, "")}:${tag}`,
			};
		});
}

/**
 * Downloads a model and reports progress from 0 to 1.
 * @param {string} model
 * @param {(progress: number, status: string) => void} onProgress
 * @param {AbortSignal} [signal]
 */
async function pull(model, onProgress, signal) {
	await ensureRunning();
	const response = await fetch(`${HOST}/api/pull`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ model, stream: true }),
		signal,
	});
	if (!response.ok || !response.body) {
		throw new Error(`Download failed: HTTP ${response.status}`);
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let last = "";
	const follow = (progress, status) => {
		last = status;
		onProgress(progress, status);
	};
	let buffer = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		buffer += decoder.decode(value, { stream: true });
		const lines = buffer.split("\n");
		buffer = lines.pop();
		for (const line of lines) report(line, follow);
	}
	report(buffer, follow);
	// Android can end Ollama in the middle: then the answer just stops.
	if (last !== "success") {
		throw new Error(
			"The download stopped before it was complete. Start it again: it goes on where it stopped.",
		);
	}
}

function report(line, onProgress) {
	if (!line.trim()) return;
	let event;
	try {
		event = JSON.parse(line);
	} catch {
		return;
	}
	if (event.error) throw new Error(event.error);
	const progress = event.total ? event.completed / event.total || 0 : null;
	onProgress(progress, event.status || "");
}

async function remove(model) {
	await ensureRunning();
	const response = await fetch(`${HOST}/api/delete`, {
		method: "DELETE",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ model }),
	});
	if (!response.ok) throw new Error(`Delete failed: HTTP ${response.status}`);
}

async function fetchWithTimeout(url, options, ms) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), ms);
	try {
		return await fetch(url, { ...options, signal: controller.signal });
	} finally {
		clearTimeout(timer);
	}
}
