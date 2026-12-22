// A strict MCP server for tests: `node mcpServer.mjs` talks over stdin and
// stdout, serve() over HTTP. It refuses clients that skip a step.
import http from "node:http";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const TOOLS = [
	{
		name: "add",
		title: "Add numbers",
		description: "Adds two numbers",
		inputSchema: {
			$schema: "https://json-schema.org/draft/2020-12/schema",
			type: "object",
			properties: { a: { type: "integer" }, b: { type: "number" } },
			required: ["a", "b"],
			additionalProperties: false,
		},
	},
	{ name: "whoami", inputSchema: { type: "object" } },
	{ name: "fail", inputSchema: { type: "object" } },
	{ name: "hang", inputSchema: { type: "object" } },
	{ name: "crash", inputSchema: { type: "object" } },
];

/** One conversation: answers a message, or null when no answer is due. */
function conversation() {
	let greeted = false;
	let ready = false;
	const seen = [];
	return { seen, answer };

	function answer(message) {
		seen.push(message);
		const { id, method, params } = message;
		const reply = (result) => ({ jsonrpc: "2.0", id, result });
		const fail = (text) => ({
			jsonrpc: "2.0",
			id,
			error: { code: -32600, message: text },
		});
		if (method === "initialize") {
			greeted = true;
			return reply({
				protocolVersion: params.protocolVersion,
				capabilities: { tools: {} },
				serverInfo: { name: "test", version: "1" },
			});
		}
		if (method === "notifications/initialized") ready = greeted;
		if (id === undefined || !method) return null;
		if (!ready) return fail("You did not say hello");
		if (method === "tools/list") {
			return params?.cursor === "2"
				? reply({ tools: TOOLS.slice(1) })
				: reply({ tools: TOOLS.slice(0, 1), nextCursor: "2" });
		}
		if (method !== "tools/call") return fail(`Unknown: ${method}`);
		const text = (it) => ({ content: [{ type: "text", text: String(it) }] });
		const { name, arguments: args } = params;
		if (name === "add") return reply(text(args.a + args.b));
		if (name === "whoami") {
			return reply(text(`${process.env.WHO} in ${process.cwd()}`));
		}
		if (name === "fail")
			return reply({ ...text("no such row"), isError: true });
		if (name === "crash") {
			console.error("out of memory");
			process.exit(3);
		}
		return null;
	}
}

/**
 * @param {{stream?: boolean, token?: string}} options stream: answers come as
 * events, after a question to the client
 */
export async function serve({ stream = false, token = "" } = {}) {
	const sessions = new Map();
	const requests = [];
	let count = 0;
	const server = http.createServer(async (request, response) => {
		const { method, headers, url } = request;
		let raw = "";
		for await (const part of request) raw += part;
		requests.push({ method, url, headers });
		const end = (status, body = "", more = {}) =>
			response.writeHead(status, more).end(body);
		if (url === "/moved") return end(307, "", { location: "/mcp" });
		if (url === "/away") {
			return end(307, "", { location: "http://127.0.0.2:9/mcp" });
		}
		if (url === "/page") return end(200, "<h1>Hello</h1>");
		if (url !== "/mcp") return end(404);
		if (token && headers.authorization !== `Bearer ${token}`) return end(401);
		if (method === "DELETE") {
			sessions.delete(headers["mcp-session-id"]);
			return end(200);
		}
		const message = JSON.parse(raw);
		let session = headers["mcp-session-id"];
		if (message.method === "initialize") {
			session = `s${++count}`;
			sessions.set(session, conversation());
		} else if (!sessions.has(session)) return end(404, "No such session");
		else if (!headers["mcp-protocol-version"]) return end(400, "No version");
		const reply = sessions.get(session).answer(message);
		if (!reply) {
			if (message.params?.name === "hang") return;
			return end(202);
		}
		const own = { "mcp-session-id": session };
		if (!stream) {
			return end(200, JSON.stringify(reply), {
				...own,
				"content-type": "application/json",
			});
		}
		response.writeHead(200, { ...own, "content-type": "text/event-stream" });
		const event = (it) => `event: message\ndata: ${JSON.stringify(it)}\n\n`;
		response.write(
			`: hi\n\n${event({ jsonrpc: "2.0", id: 1, method: "ping" })}`,
		);
		const text = event(reply);
		response.write(text.slice(0, 40));
		setTimeout(() => response.write(text.slice(40)), 20);
	});
	await new Promise((done) => server.listen(0, "127.0.0.1", done));
	return {
		url: `http://127.0.0.1:${server.address().port}`,
		requests,
		sessions,
		stop() {
			server.closeAllConnections();
			server.close();
		},
	};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { answer } = conversation();
	console.log("Starting the test server");
	readline.createInterface({ input: process.stdin }).on("line", (line) => {
		const reply = answer(JSON.parse(line));
		if (reply) console.log(JSON.stringify(reply));
	});
}
