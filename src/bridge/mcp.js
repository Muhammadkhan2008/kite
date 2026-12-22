import tools from "./tools";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = `You are working in Kite, a code editor on the user's Android phone. These tools control the editor the user is looking at.
- After creating a project or folder for the user, call open_folder so it appears in the file explorer.
- After creating or changing the main file, call open_file so the user sees it.
- For web apps use start_server and then preview_page with show=true.
- Paths are absolute. In Kite's terminal the user's files are in /public and /sdcard.
- In a shell the command "kite <path>" does the same as open_file and open_folder.`;

/**
 * Answers one Model Context Protocol message (JSON-RPC), the way every coding
 * agent (Claude Code, Codex, OpenCode, Gemini, Qwen, Copilot) talks to tools.
 * @param {any} message one message or a list of them
 * @param {"inside"|"outside"} caller
 * @returns {Promise<object|object[]|null>} null when no answer is due
 */
export default async function mcp(message, caller) {
	if (Array.isArray(message)) {
		const answers = await Promise.all(message.map((one) => mcp(one, caller)));
		const due = answers.filter(Boolean);
		return due.length ? due : null;
	}
	const { id, method, params } = message || {};
	if (id === undefined || id === null) return null;
	const answer = (result) => ({ jsonrpc: "2.0", id, result });
	const fail = (code, text) => ({
		jsonrpc: "2.0",
		id,
		error: { code, message: text },
	});
	switch (method) {
		case "initialize":
			return answer({
				protocolVersion: VERSIONS.includes(params?.protocolVersion)
					? params.protocolVersion
					: VERSIONS[1],
				capabilities: { tools: {} },
				serverInfo: {
					name: "kite",
					title: "Kite editor",
					version: globalThis.BuildInfo?.version || "1.0.0",
				},
				instructions: INSTRUCTIONS,
			});
		case "ping":
			return answer({});
		case "tools/list":
			return answer({ tools: tools.map(describe) });
		case "tools/call": {
			const tool = tools.find((item) => item.name === params?.name);
			if (!tool) return fail(-32602, `Kite has no tool "${params?.name}"`);
			return answer(await call(tool, params.arguments || {}, caller));
		}
		default:
			return fail(-32601, `Kite does not know "${method}"`);
	}
}

function describe({ name, description, input, required = [], changes }) {
	return {
		name,
		description,
		inputSchema: { type: "object", properties: input, required },
		annotations: {
			readOnlyHint: !changes,
			destructiveHint: Boolean(changes),
			openWorldHint: false,
		},
	};
}

/** A failure is an answer too: the agent reads it and does something else. */
async function call(tool, args, caller) {
	const missing = (tool.required || []).filter(
		(name) => args[name] === undefined || args[name] === "",
	);
	const reply = (text, isError = false) => ({
		content: [{ type: "text", text }],
		isError,
	});
	if (missing.length) return reply(`Missing: ${missing.join(", ")}`, true);
	try {
		return reply(await tool.run(args, caller));
	} catch (error) {
		return reply(String(error?.message || error), true);
	}
}
