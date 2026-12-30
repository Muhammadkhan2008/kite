import secrets, { SECRETS } from "lib/secrets";
import servers from "mcp/servers";
import catalogue from "./catalogue";
import { callService } from "./service";

/**
 * The services the user connected. What they typed is encrypted by the phone.
 * @typedef {{id: string, connector: import("./catalogue").Connector, name: string, values: Record<string, string>}} Connection
 */
export default { list, get, connect, disconnect, tools };

/** @returns {Connection[]} */
function list() {
	return Object.entries(read()).flatMap(([id, values]) => {
		const connector = catalogue.find((it) => it.id === id.split(":")[0]);
		if (!connector) return [];
		return [{ id, connector, name: values.title || connector.name, values }];
	});
}

function get(id) {
	return list().find((it) => it.id === id);
}

/**
 * Checks what the user typed at the service, then keeps it.
 * @param {import("./catalogue").Connector} connector
 * @param {Record<string, string>} given
 * @param {AbortSignal} [signal]
 */
async function connect(connector, given, signal) {
	const values = Object.fromEntries(
		Object.entries(given).map(([key, value]) => [key, value.trim()]),
	);
	if (values.base) values.base = plainBase(values.base);
	const id = values.title
		? `${connector.id}:${values.title.toLowerCase()}`
		: connector.id;
	if (connector.test) {
		const answer = await callService(
			{ connector, values },
			{ path: connector.test },
			signal,
		);
		if (!answer.ok) throw new Error(refusal(connector, answer));
	}
	if (connector.mcp) {
		const { lookAt } = await import("mcp/index");
		const server = serverOf(connector, values);
		try {
			await lookAt(server, { terminalPath: null }, signal);
		} catch (error) {
			if (!isLoginRefused(error)) throw error;
			throw new Error(refusal(connector, error));
		}
		await servers.save([server]);
	}
	await write({ ...read(), [id]: values });
	return id;
}

async function disconnect(id) {
	const { [id]: gone, ...kept } = read();
	const connector = catalogue.find((it) => it.id === id.split(":")[0]);
	if (connector?.mcp) await servers.remove(connector.name);
	if (gone) await write(kept);
}

/** One tool for each API, for the agent. MCP servers bring their own. */
function tools() {
	const names = new Set();
	return list()
		.filter(({ connector }) => !connector.mcp)
		.map((connection) => toolOf(connection, names));
}

function toolOf(connection, names) {
	const { connector, name, id, values } = connection;
	const base = connector.base || values.base;
	const plain = id.replace(/[^a-z0-9]+/gi, "_").slice(0, 50);
	const toolName = names.has(plain) ? `${plain}_${names.size}` : plain;
	names.add(plain);
	return {
		name: `connect_${toolName}`,
		description:
			`[${name}] Call the API of the user's account at ${name}: ${connector.about}. Kite adds the login; you never see it and must not ask for it. ${connector.docs || ""}`.trim(),
		risk: "outside",
		icon: "extension",
		place: new URL(base.replace("{token}", "")).host,
		parameters: {
			type: "object",
			properties: {
				method: {
					type: "string",
					enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
					description: "Default GET",
				},
				path: {
					type: "string",
					description: `Path after ${base.replace(/\/bot\{token\}/, "")}, with the query`,
				},
				body: { type: "object", description: "JSON to send" },
			},
			required: ["path"],
		},
		title: ({ method = "GET", path }) => `${name}: ${method} ${path}`,
		async run({ method, path, body }, { signal }) {
			const answer = await callService(
				connection,
				{ method, path, body },
				signal,
			);
			const text = `${answer.status}\n${answer.text || "(no text)"}`;
			if (!answer.ok) throw new Error(`${name} answered ${text}`);
			return text;
		},
	};
}

/** Its name is the connector's, so the tools say where they belong. */
function serverOf({ name, mcp, headers }, values) {
	return {
		name,
		enabled: true,
		url: mcp,
		headers: headers?.(values) || { Authorization: `Bearer ${values.token}` },
	};
}

function plainBase(text) {
	const address = /^https?:\/\//.test(text) ? text : `https://${text}`;
	let url;
	try {
		url = new URL(address);
	} catch {
		throw new Error(`"${text}" is not an address`);
	}
	return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

function isLoginRefused({ status, message }) {
	if (status === 401 || status === 403) return true;
	// GitHub, for what cannot be a token.
	return status === 400 && /authorization header/i.test(message);
}

function refusal({ name, refusedWith }, answer) {
	const { status, text } = answer;
	if (isLoginRefused(answer) || status === refusedWith) {
		return `${name} does not accept this login (${status}). Check that it is complete and has the rights it needs.`;
	}
	// Slack says 200 and why it refuses.
	const reason = text.match(/"error"\s*:\s*"(\w*auth\w*|token_\w+)"/)?.[1];
	if (reason) {
		return `${name} does not accept this login (${reason}). Check that it is complete and has the rights it needs.`;
	}
	return `${name} answered ${status}: ${text.slice(0, 200)}`;
}

function read() {
	try {
		return JSON.parse(secrets.get(SECRETS.connectors) || "{}") || {};
	} catch {
		return {};
	}
}

function write(all) {
	const isEmpty = !Object.keys(all).length;
	return secrets.set(SECRETS.connectors, isEmpty ? null : JSON.stringify(all));
}
