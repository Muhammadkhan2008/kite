import plainSchema from "./schema";

/** What every provider allows as the name of a tool. */
const LONGEST_NAME = 64;
const LONGEST_TEXT = 1000;
const LONGEST_ANSWER = 20_000;

/**
 * A server's tool as a tool of the agent. It always counts as a risk: what
 * the server says about its own tools ("only reads") cannot be checked.
 * @param {import("./servers").OutsideServer} server
 * @param {{name: string, title?: string, description?: string, inputSchema?: object}} tool
 * @param {Set<string>} names names already given to tools
 * @param {(args: object, signal: AbortSignal) => Promise<object>} call
 * @returns {import("agent/tools").AgentTool}
 */
export default function agentTool(server, tool, names, call) {
	const label = tool.title || tool.name;
	return {
		name: freeName(`mcp_${plain(server.name)}_${plain(tool.name)}`, names),
		description: `[${server.name}] ${tool.description || label}`.slice(
			0,
			LONGEST_TEXT,
		),
		risk: "outside",
		place: server.url
			? new URL(server.url).host
			: [server.command, ...(server.args || [])].join(" "),
		parameters: plainSchema(tool.inputSchema),
		title: () => `${server.name}: ${label}`,
		async run(args, { signal }) {
			const result = await call(args, signal);
			const text = readable(result);
			if (result?.isError) throw new Error(text);
			return text;
		},
	};
}

function plain(name) {
	return name.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "x";
}

function freeName(wanted, names) {
	let name = wanted.slice(0, LONGEST_NAME);
	for (let count = 2; names.has(name); count++) {
		const end = `_${count}`;
		name = wanted.slice(0, LONGEST_NAME - end.length) + end;
	}
	names.add(name);
	return name;
}

function readable({ content, structuredContent } = {}) {
	const parts = [content || []].flat().map(partText).filter(Boolean);
	if (!parts.length && structuredContent) {
		parts.push(JSON.stringify(structuredContent, null, 1));
	}
	const text = parts.join("\n\n") || "Done. The tool answered nothing.";
	return text.length > LONGEST_ANSWER
		? `${text.slice(0, LONGEST_ANSWER)}\n… (${text.length - LONGEST_ANSWER} more letters left out)`
		: text;
}

function partText({ type, text, mimeType, resource, uri, name }) {
	if (type === "text") return text;
	if (type === "resource") return resource?.text || `(file ${resource?.uri})`;
	if (type === "resource_link") return `${name || "Link"}: ${uri}`;
	return `(${type}${mimeType ? `, ${mimeType}` : ""}: Kite cannot show it to the model)`;
}
