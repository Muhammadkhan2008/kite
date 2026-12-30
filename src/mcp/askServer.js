import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import inOwnNetwork from "utils/ownNetwork";
import servers from "./servers";

const EXAMPLE = `{
  "mcpServers": {
    "my server": {
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}`;

/**
 * Asks for a server at an address.
 * @returns {Promise<import("./servers").OutsideServer[]|null>} null when the user left
 */
export async function askAddress() {
	const url = await prompt("Address of the MCP server", "", "url", {
		required: true,
		placeholder: "https://example.com/mcp",
		test: isWebAddress,
	});
	if (!url) return null;
	const { hostname } = new URL(url.trim());
	const token = await prompt(
		"Token (leave empty if the server needs none)",
		"",
		"password",
		{ allowEmpty: true },
	);
	if (token === null || token === undefined) return null;
	const words = hostname.replace(/^(www|mcp|api)\./, "").split(".");
	const name = await askName(inOwnNetwork(hostname) ? hostname : words[0]);
	if (!name) return null;
	const headers = token.trim() ? { Authorization: bearer(token.trim()) } : {};
	return checked([{ name, enabled: true, url: url.trim(), headers }]);
}

/** Asks for a program that runs in the terminal. */
export async function askCommand() {
	const line = await prompt("Command that starts the server", "", "text", {
		required: true,
		capitalize: false,
		placeholder: "npx -y @modelcontextprotocol/server-memory",
	});
	const [command, ...args] = words(line || "");
	if (!command) return null;
	const last = args.findLast((it) => !it.startsWith("-")) || command;
	const name = await askName(
		last
			.split("/")
			.pop()
			.replace(/@[^@]*$/, "")
			.replace(/^(mcp-)?server-/, ""),
	);
	if (!name) return null;
	return checked([{ name, enabled: true, command, args, env: {} }]);
}

/**
 * Asks for the configuration other editors use.
 * @param {string} [text] what is edited
 * @param {string} [editing] the name of the server it is about
 */
export async function askConfiguration(text = "", editing = "") {
	const given = await prompt("Configuration (JSON)", text, "textarea", {
		required: true,
		capitalize: false,
		placeholder: EXAMPLE,
	});
	return given ? checked(servers.parse(given), editing) : null;
}

/** What the user should know before a server is used the first time. */
async function checked(list, editing = "") {
	const taken = new Set(servers.list().map(({ name }) => name));
	const replaced = list.filter(
		({ name }) => name !== editing && taken.has(name),
	);
	const open = list.filter(({ url }) => url && isOpen(url));
	const programs = list.filter(({ command }) => command);
	const warnings = [
		...replaced.map(
			({ name }) => `It takes the place of your server "${name}".`,
		),
		...open.map(
			({ url }) =>
				`${url} is not encrypted: others in the same network can read the token and what the agent sends.`,
		),
		programs.length
			? `The agent will start this in your terminal, where it can use your files and the internet:\n${programs
					.map(({ command, args }) => [command, ...args].join(" "))
					.join("\n")}`
			: "",
	].filter(Boolean);
	if (!warnings.length) return list;
	const yes = await confirm("Do you trust it?", warnings.join("\n\n"));
	return yes ? list : null;
}

function askName(proposed) {
	return prompt("Name", proposed, "text", {
		required: true,
		capitalize: false,
		test: (name) => !!name.trim(),
	});
}

function bearer(token) {
	return /^\S+\s+\S/.test(token) ? token : `Bearer ${token}`;
}

function isWebAddress(url) {
	try {
		return /^https?:$/.test(new URL(url.trim()).protocol);
	} catch {
		return false;
	}
}

function isOpen(url) {
	const { protocol, hostname } = new URL(url);
	return protocol === "http:" && !inOwnNetwork(hostname);
}

/** The words of a command line; quotes keep spaces together. */
function words(line) {
	const found = line.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g);
	return [...found].map(([word]) =>
		word.replace(/"([^"]*)"|'([^']*)'/g, "$1$2"),
	);
}
