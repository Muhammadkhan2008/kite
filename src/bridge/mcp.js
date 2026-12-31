import tools from "./tools";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = `You are running in the terminal of Kite, a code editor on the user's Android phone, like an agent in the terminal of VS Code. These tools control the editor the user is looking at. Use them without being asked to; there is no other editor, browser or desktop here.
- "here", "yahan", "in this project", "in the editor": the project the user has open. get_editor_state names it, with the file on screen and the selected text. Save new files there, normally your working directory.
- You made a project or a folder: open_folder, so it appears in the file explorer. You made or changed the main file: open_file.
- "Open it", "show it", "run it here" for a page or a browser game: preview_page with show=true. An HTML file needs no server, give its path. Else start_server first. It also tells you the errors of the page and how it looks: fix them before you say it is done.
- The user names a service (Supabase, GitHub, Vercel, …) or wants a database or a deploy: list_connectors shows the accounts the user connected in Kite and use_connector works in them. This is what they are connected for. Kite adds the login, so do not ask for a token.
- Before a bigger job (website, app, API) look at list_skills.
- Paths are absolute. The user's files are in /public and /sdcard. In a shell "kite <path>" does the same as open_file and open_folder, "kite preview <file>" shows a page.
- Kite itself is not part of the task: its app folder, settings, extensions and keys are closed to programs in the terminal. Do not look for ways in.`;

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

/** @param {string} dataUrl */
function pictureOf(dataUrl) {
	const [, mimeType, data] = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
	return { type: "image", mimeType, data };
}

/** A failure is an answer too: the agent reads it and does something else. */
async function call(tool, args, caller) {
	const missing = (tool.required || []).filter(
		(name) => args[name] === undefined || args[name] === "",
	);
	const reply = (answer, isError = false) => {
		const { text, images = [] } =
			typeof answer === "string" ? { text: answer } : answer;
		return {
			content: [{ type: "text", text }, ...images.map(pictureOf)],
			isError,
		};
	};
	if (missing.length) return reply(`Missing: ${missing.join(", ")}`, true);
	try {
		return reply(await tool.run(args, caller));
	} catch (error) {
		return reply(String(error?.message || error), true);
	}
}
