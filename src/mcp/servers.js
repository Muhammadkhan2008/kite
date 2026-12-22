import secrets, { SECRETS } from "lib/secrets";

/**
 * A Model Context Protocol server whose tools the agent may use: at an
 * address, or a program Kite starts in the terminal.
 * @typedef {object} OutsideServer
 * @property {string} name
 * @property {boolean} enabled
 * @property {string} [url]
 * @property {Record<string, string>} [headers]
 * @property {string} [command]
 * @property {string[]} [args]
 * @property {Record<string, string>} [env]
 */

const ENV_NAME = /^[A-Za-z_]\w*$/;
const HEADER_NAME = /^[\w!#$%&'*+.^`|~-]+$/;
const LONGEST_NAME = 40;

/** Headers and variables hold tokens, so the whole list is encrypted. */
export default { list, save, remove, parse, configOf };

/** @returns {OutsideServer[]} */
function list() {
	return Object.entries(read()).map(([name, server]) => ({
		...server,
		name,
		enabled: server.enabled !== false,
	}));
}

/**
 * Keeps servers, in the place of others with the same name.
 * @param {OutsideServer[]} servers
 * @param {string} [before] the name one of them had
 */
async function save(servers, before) {
	const kept = read();
	if (before && !servers.some(({ name }) => name === before)) {
		delete kept[before];
	}
	for (const { name, ...server } of servers) kept[name] = server;
	await secrets.set(SECRETS.outsideServers, JSON.stringify(kept));
}

async function remove(name) {
	const { [name]: gone, ...kept } = read();
	const left = Object.keys(kept).length ? JSON.stringify(kept) : null;
	if (gone) await secrets.set(SECRETS.outsideServers, left);
}

/**
 * Reads the configuration other editors and agents use, so it can be pasted:
 * `{"mcpServers": {"github": {"url": "…"}}}`, also without the outer part.
 * @param {string} text
 * @returns {OutsideServer[]}
 */
function parse(text) {
	let config;
	try {
		config = JSON.parse(text);
	} catch (error) {
		throw new Error(`This is not valid JSON: ${error.message}`);
	}
	const named = config?.mcpServers || config?.servers || config;
	if (!named || typeof named !== "object" || Array.isArray(named)) {
		throw new Error('Expected {"mcpServers": {"name": {…}}}');
	}
	if (addressOf(named) || typeof named.command === "string") {
		throw new Error('The server has no name: {"mcpServers": {"name": {…}}}');
	}
	const servers = Object.entries(named).map(([name, given]) =>
		check(name, given),
	);
	if (!servers.length) throw new Error("There is no server in it");
	return servers;
}

/** The same format again, to edit it. */
function configOf({ name, enabled, ...server }) {
	return JSON.stringify({ mcpServers: { [name]: server } }, null, 2);
}

function check(givenName, given) {
	const name = givenName.trim().slice(0, LONGEST_NAME);
	const fail = (text) => {
		throw new Error(`${name || "Server"}: ${text}`);
	};
	if (!name) fail("the name is missing");
	if (!given || typeof given !== "object") fail("expected {…}");
	const enabled = given.enabled !== false && given.disabled !== true;
	const url = addressOf(given);
	if (url) {
		if (given.type === "sse") {
			fail(
				"this server uses the old SSE connection. Use its Streamable HTTP address, which often ends in /mcp",
			);
		}
		if (!isAddress(url)) fail("the address must start with https://");
		const headers = texts(given.headers, HEADER_NAME, "header", fail);
		return { name, enabled, url, headers };
	}
	if (typeof given.command !== "string" || !given.command.trim()) {
		fail('expected "url" or "command"');
	}
	if (given.args !== undefined && !Array.isArray(given.args)) {
		fail('"args" must be a list');
	}
	return {
		name,
		enabled,
		command: given.command.trim(),
		args: (given.args || []).map(String),
		env: texts(given.env, ENV_NAME, "variable", fail),
	};
}

/** Editors do not agree on the name of the address. */
function addressOf({ url, serverUrl, httpUrl }) {
	const address = url ?? serverUrl ?? httpUrl;
	return typeof address === "string" ? address.trim() : "";
}

function isAddress(url) {
	try {
		return /^https?:$/.test(new URL(url).protocol);
	} catch {
		return false;
	}
}

function texts(given = {}, pattern, what, fail) {
	const entries = Object.entries(given || {});
	for (const [name, value] of entries) {
		if (!pattern.test(name)) fail(`"${name}" cannot be the name of a ${what}`);
		if (/[\r\n]/.test(String(value)) && what === "header") {
			fail(`the ${what} "${name}" has a line break`);
		}
	}
	return Object.fromEntries(entries.map(([name, it]) => [name, String(it)]));
}

function read() {
	try {
		return JSON.parse(secrets.get(SECRETS.outsideServers) || "{}") || {};
	} catch {
		return {};
	}
}
