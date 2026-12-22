import { inFolder, quote, start, stop } from "lib/alpine";

/** What the script prints when it is there to listen. */
const READY = "kite-mcp-ready";
const LINES_KEPT = 12;

/**
 * Starts a server as a program in the terminal. Both sides send one JSON
 * message a line (stdio).
 * @param {import("./servers").OutsideServer} server
 * @param {(message: object) => object|null} answer answers what the server asks
 * @param {string|null} folder the project's folder in the terminal
 */
export default function terminalTransport(
	{ command, args = [], env = {} },
	answer,
	folder,
) {
	const waiting = new Map();
	const said = [];
	let id = null;
	let closed = false;
	let ready = () => {};
	let failed = () => {};
	return { open, request, notify: write, close };

	async function open() {
		if (!globalThis.Executor || !(await globalThis.Terminal?.isInstalled())) {
			throw new Error("It runs in the terminal, so set up the terminal first");
		}
		const listening = new Promise((resolve, reject) => {
			ready = resolve;
			failed = reject;
		});
		const names = Object.keys(env);
		const program = [command, ...args].map(quote).join(" ");
		// The values go in through the pipe: in the command, every program on
		// the phone's process list would show the tokens.
		const variables = names.map(
			(name) =>
				`export ${name}="$(IFS= read -r line; printf %s "$line" | base64 -d)"`,
		);
		const script = [`echo ${READY}`, ...variables, `exec ${program}`];
		const process = await start(inFolder(script.join("\n"), folder), onOutput);
		id = process.id;
		process.done.then(onExit);
		if (closed) return void stop(id);
		await listening;
		for (const name of names) await writeLine(toBase64(env[name]));
	}

	function request(message, signal) {
		return new Promise((resolve, reject) => {
			waiting.set(message.id, { resolve, reject });
			signal?.addEventListener("abort", () => waiting.delete(message.id));
			write(message).catch(reject);
		});
	}

	function write(message) {
		return writeLine(JSON.stringify(message));
	}

	async function writeLine(line) {
		// Not sent, so it is safe to send it to a new one.
		if (closed) throw Object.assign(stopped(), { code: "session" });
		await Executor.BackgroundExecutor.write(id, line);
	}

	function onOutput(text) {
		for (const line of text.split("\n")) {
			if (line.trim() === READY) ready();
			else if (line.trim()) onLine(line.trim());
		}
	}

	function onLine(line) {
		let messages;
		try {
			messages = [JSON.parse(line)].flat();
		} catch {
			messages = [];
		}
		if (!messages.some((it) => it?.jsonrpc)) {
			said.push(line.slice(0, 300));
			if (said.length > LINES_KEPT) said.shift();
			return;
		}
		for (const message of messages) {
			const due = !message.method && waiting.get(message.id);
			if (due) {
				waiting.delete(message.id);
				due.resolve(message);
				continue;
			}
			const reply = message.method && answer(message);
			if (reply) write(reply).catch(() => {});
		}
	}

	function onExit(code) {
		closed = true;
		const error = stopped(code);
		failed(error);
		for (const { reject } of waiting.values()) reject(error);
		waiting.clear();
	}

	function stopped(code) {
		const why = said.length ? `:\n${said.join("\n")}` : "";
		const how = code === undefined ? "" : ` (exit code ${code})`;
		return new Error(`The program stopped${how}${why}`);
	}

	function close() {
		if (closed) return;
		closed = true;
		if (id) void stop(id);
	}
}

function toBase64(text) {
	const bytes = new TextEncoder().encode(text);
	return btoa(String.fromCharCode(...bytes));
}
