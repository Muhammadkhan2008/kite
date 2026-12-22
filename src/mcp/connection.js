import httpTransport from "./httpTransport";
import terminalTransport from "./terminalTransport";

const VERSION = "2025-06-18";
const KNOWN = [VERSION, "2025-11-25", "2025-03-26", "2024-11-05"];
/** A program may be downloaded first, for example by npx. */
const START_SECONDS = { url: 20, command: 120 };
const CALL_SECONDS = 300;
const MOST_PAGES = 20;

/** A conversation with one server: hello, its tools, and calls of them. */
export default class Connection {
	/** The server says its list of tools is another one now. */
	stale = false;
	#server;
	#folder;
	#transport = null;
	#opened = null;
	#lastId = 0;

	/**
	 * @param {import("./servers").OutsideServer} server
	 * @param {string|null} folder the project's folder in the terminal
	 */
	constructor(server, folder) {
		this.#server = server;
		this.#folder = folder;
	}

	/**
	 * @param {AbortSignal} signal
	 * @returns {Promise<Array<{name: string, description?: string, inputSchema?: object}>>}
	 */
	async tools(signal) {
		const tools = [];
		let cursor;
		for (let page = 0; page < MOST_PAGES; page++) {
			const result = await this.#ask("tools/list", cursor && { cursor }, {
				signal,
				seconds: this.#startSeconds,
			});
			tools.push(...(result?.tools || []));
			cursor = result?.nextCursor;
			if (!cursor) break;
		}
		this.stale = false;
		return tools;
	}

	/** @returns {Promise<{content?: object[], structuredContent?: object, isError?: boolean}>} */
	call(name, args, signal) {
		return this.#ask(
			"tools/call",
			{ name, arguments: args },
			{ signal, seconds: CALL_SECONDS },
		);
	}

	/** Ends the conversation; the next question starts a new one. */
	close() {
		this.#transport?.close();
		this.#transport = null;
		this.#opened = null;
	}

	get #startSeconds() {
		return START_SECONDS[this.#server.url ? "url" : "command"];
	}

	/** Asks, and once more when the server had forgotten Kite or had ended. */
	async #ask(method, params, options) {
		await this.#open(options.signal);
		try {
			return await this.#request(method, params, options);
		} catch (error) {
			if (error.code !== "session") throw error;
			this.close();
			await this.#open(options.signal);
			return this.#request(method, params, options);
		}
	}

	#open(signal) {
		this.#opened ||= this.#hello(signal).catch((error) => {
			this.close();
			throw error;
		});
		return this.#opened;
	}

	async #hello(signal) {
		const seconds = this.#startSeconds;
		const answer = (message) => this.#answer(message);
		this.#transport = this.#server.url
			? httpTransport(this.#server, answer)
			: terminalTransport(this.#server, answer, this.#folder);
		await limited(this.#transport.open(), { signal, seconds });
		const result = await this.#request(
			"initialize",
			{
				protocolVersion: VERSION,
				capabilities: {},
				clientInfo: {
					name: "kite",
					title: "Kite",
					version: globalThis.BuildInfo?.version || "1.0.0",
				},
			},
			{ signal, seconds },
		);
		if (!KNOWN.includes(result?.protocolVersion)) {
			throw new Error(
				`The server speaks MCP version ${result?.protocolVersion}, which Kite does not know`,
			);
		}
		this.#transport.version = result.protocolVersion;
		await this.#transport.notify({
			jsonrpc: "2.0",
			method: "notifications/initialized",
		});
	}

	async #request(method, params, { signal, seconds }) {
		const id = ++this.#lastId;
		const transport = this.#transport;
		const message = { jsonrpc: "2.0", id, method, ...(params && { params }) };
		const ending = new AbortController();
		let reply;
		try {
			const asked = transport.request(message, ending.signal);
			reply = await limited(asked, { signal, seconds });
		} catch (error) {
			ending.abort();
			if (error.code === "stopped" && method !== "initialize") {
				transport
					.notify({
						jsonrpc: "2.0",
						method: "notifications/cancelled",
						params: { requestId: id },
					})
					.catch(() => {});
			}
			throw error;
		}
		if (reply.error) {
			throw new Error(reply.error.message || `Error ${reply.error.code}`);
		}
		return reply.result;
	}

	/** Kite offers a server nothing but a sign of life. */
	#answer({ id, method }) {
		if (method === "notifications/tools/list_changed") this.stale = true;
		if (!method || id === undefined || id === null) return null;
		return {
			jsonrpc: "2.0",
			id,
			...(method === "ping"
				? { result: {} }
				: { error: { code: -32601, message: "Kite does not offer this" } }),
		};
	}
}

/** Ends the wait after a while, or when the user stops the task. */
function limited(promise, { signal, seconds }) {
	return new Promise((resolve, reject) => {
		const end = (error) => reject(Object.assign(error, { code: "stopped" }));
		const onAbort = () =>
			end(Object.assign(new Error("Stopped"), { name: "AbortError" }));
		const timer = setTimeout(
			() => end(new Error(`No answer in ${seconds} seconds`)),
			seconds * 1000,
		);
		if (signal?.aborted) onAbort();
		signal?.addEventListener("abort", onAbort);
		promise.then(resolve, reject).finally(() => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
		});
	});
}
