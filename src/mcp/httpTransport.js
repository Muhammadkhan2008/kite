import { readLine } from "ai/formats/sse";
import providerFetch from "ai/providerFetch";

const REDIRECTS = [301, 302, 303, 307, 308];

/**
 * Talks to a server at an address (Streamable HTTP): every message is a POST,
 * and the answer comes as JSON or as a stream of events.
 * @param {import("./servers").OutsideServer} server
 * @param {(message: object) => object|null} answer answers what the server asks
 */
export default function httpTransport({ url, headers }, answer) {
	let address = url;
	let session = null;
	const transport = {
		/** The version both sides agreed on; every later request names it. */
		version: null,
		open: async () => {},
		request,
		notify: async (message, signal) => {
			const response = await post(message, signal);
			response.body?.cancel().catch(() => {});
		},
		close() {
			if (!session) return;
			send("DELETE").then(
				(response) => response.body?.cancel().catch(() => {}),
				() => {},
			);
			session = null;
		},
	};
	return transport;

	async function request(message, signal) {
		const response = await post(message, signal);
		const given = response.headers.get("mcp-session-id");
		if (given) session = given;
		const type = response.headers.get("content-type") || "";
		if (type.includes("text/event-stream")) {
			return fromStream(response.body, message.id);
		}
		const text = await response.text();
		try {
			const found = [JSON.parse(text)]
				.flat()
				.find((it) => it?.id === message.id);
			if (found) return found;
		} catch {
			// Not JSON: most likely a web page.
		}
		throw new Error(
			`${address} does not answer like an MCP server. Check the address; it often ends in /mcp.`,
		);
	}

	async function post(message, signal) {
		const response = await send("POST", message, signal);
		if (response.ok) return response;
		const text = (await response.text().catch(() => "")).trim();
		if (response.status === 404 && session) {
			session = null;
			throw Object.assign(new Error("The session ended"), { code: "session" });
		}
		throw new Error(explain(response.status, text));
	}

	async function send(method, message, signal) {
		const { version } = transport;
		const init = {
			method,
			headers: {
				...headers,
				accept: "application/json, text/event-stream",
				...(message && { "content-type": "application/json" }),
				...(session && { "mcp-session-id": session }),
				...(version && { "mcp-protocol-version": version }),
			},
			...(message && { body: JSON.stringify(message) }),
			signal,
			followRedirects: false,
		};
		const response = await providerFetch({}, address, init);
		if (!REDIRECTS.includes(response.status)) return response;
		// Tokens are for this server only, so another one never gets them.
		const next = new URL(response.headers.get("location") || "", address);
		response.body?.cancel().catch(() => {});
		if (next.origin !== new URL(address).origin || next.href === address) {
			throw new Error(
				`The server moved to ${next.origin}. Enter that address if you trust it.`,
			);
		}
		address = next.href;
		return providerFetch({}, address, init);
	}

	async function fromStream(body, id) {
		const reader = body.getReader();
		const decoder = new TextDecoder();
		let buffer = "";
		let found = null;
		const onMessage = (event) => {
			for (const message of [event].flat()) {
				if (message.id === id && !message.method) found = message;
				else {
					const reply = answer(message);
					if (reply) send("POST", reply).catch(() => {});
				}
			}
		};
		try {
			while (!found) {
				const { done, value } = await reader.read();
				if (done) break;
				const lines = (buffer + decoder.decode(value, { stream: true })).split(
					/\r?\n/,
				);
				buffer = lines.pop();
				for (const line of lines) readLine(line, onMessage);
			}
			if (!found) readLine(buffer, onMessage);
		} finally {
			reader.cancel().catch(() => {});
		}
		if (!found) throw new Error("The server ended the answer too early");
		return found;
	}
}

function explain(status, text) {
	if (status === 401 || status === 403) {
		return `The server refused Kite (${status}). It needs a token: add it to the server's "headers", for example "Authorization": "Bearer …". Signing in with a browser window (OAuth) is not supported.`;
	}
	if (status === 404 || status === 405) {
		return `There is no MCP server at this address (${status}). It often ends in /mcp.`;
	}
	return `The server answered ${status}${text ? `: ${text.slice(0, 300)}` : ""}`;
}
