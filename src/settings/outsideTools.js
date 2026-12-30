import { getWorkspace } from "agent/workspace";
import settingsPage from "components/settingsPage";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import select from "dialogs/select";
import { askAddress, askCommand, askConfiguration } from "mcp/askServer";
import { lookAt } from "mcp/index";
import servers from "mcp/servers";

const NEW_ADDRESS = "new-address";
const NEW_COMMAND = "new-command";
const NEW_PASTE = "new-paste";

const SERVER = "server:";
const ASK = {
	[NEW_ADDRESS]: askAddress,
	[NEW_COMMAND]: askCommand,
	[NEW_PASTE]: () => askConfiguration(),
};

/** The page that is open now. */
let shown = null;

/**
 * Settings › AI Agent › Outside tools: servers of the Model Context Protocol
 * whose tools the agent may use.
 */
export default function outsideToolsSettings() {
	const list = servers.list();
	const items = [
		...list.map((server) => ({
			key: `${SERVER}${server.name}`,
			text: server.name,
			value: server.enabled ? "On" : "Off",
			icon: "extension",
			info: server.url || [server.command, ...(server.args || [])].join(" "),
			chevron: true,
			category: "Your servers",
		})),
		{
			key: NEW_ADDRESS,
			text: "Add a server at an address",
			info: "For example of GitHub, a database or your company",
			icon: "public",
			chevron: true,
			category: "Add",
		},
		{
			key: NEW_COMMAND,
			text: "Add a program in the terminal",
			info: "For example: npx -y @modelcontextprotocol/server-memory",
			icon: "terminal",
			chevron: true,
			category: "Add",
		},
		{
			key: NEW_PASTE,
			text: "Paste a configuration",
			info: "The mcpServers part from Cursor, Claude or a server's instructions",
			icon: "paste",
			chevron: true,
			category: "Add",
		},
	];
	shown?.hide();
	const page = settingsPage("Outside tools", items, onItem, undefined, {
		preserveOrder: true,
		valueInTail: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
	});
	shown = page;
	page.onClose(() => {
		if (shown === page) shown = null;
	});
	page.show();
	return page;
}

async function onItem(key) {
	if (!(key in ASK)) return serverMenu(key.slice(SERVER.length));
	try {
		await keep(await ASK[key]());
	} catch (error) {
		say("Outside tools", error.message);
	}
}

async function serverMenu(name) {
	const server = servers.list().find((it) => it.name === name);
	if (!server) return;
	const choice = await select(name, [
		["look", "Show its tools"],
		["toggle", server.enabled ? "Switch off" : "Switch on"],
		["edit", "Edit"],
		["remove", "Remove"],
	]);
	if (choice === "look") return showTools(server);
	if (choice === "toggle") {
		await servers.save([{ ...server, enabled: !server.enabled }]);
		reopen();
	}
	if (choice === "edit") {
		try {
			const text = servers.configOf(server);
			const edited = await askConfiguration(text, name);
			if (edited) await keep(edited, name);
		} catch (error) {
			say(name, error.message);
		}
	}
	if (choice === "remove") {
		const question = `Remove "${name}" and the tokens saved with it?`;
		if (!(await confirm("Remove", question))) return;
		await servers.remove(name);
		reopen();
	}
}

/** Saves new servers and shows at once what they offer, or what is wrong. */
async function keep(added, before) {
	if (!added) return;
	await servers.save(added, before);
	reopen();
	if (added.length === 1 && added[0].enabled) await showTools(added[0]);
}

async function showTools(server) {
	const stop = new AbortController();
	loader.create(
		server.name,
		server.command
			? "Starting it. The first time, it may have to be downloaded…"
			: "Asking for its tools…",
		{ timeout: 3000, oncancel: () => stop.abort() },
	);
	let text;
	try {
		const tools = await lookAt(server, await getWorkspace(), stop.signal);
		const lines = tools.map(({ name, description }) =>
			[name, description.split("\n")[0].slice(0, 120)]
				.filter(Boolean)
				.join(": "),
		);
		text = lines.length
			? `${lines.length} tools the agent can use. It asks you before it uses one.\n\n${lines.join("\n")}`
			: "It is connected, but it offers no tools.";
	} catch (error) {
		if (stop.signal.aborted) return;
		text = error.message;
	} finally {
		loader.destroy();
	}
	say(server.name, text);
}

/** An alert shows HTML; what a server sends is only text. */
function say(title, text) {
	const $text = document.createElement("div");
	$text.textContent = text;
	alert(title, $text.innerHTML);
}

function reopen() {
	if (shown) outsideToolsSettings();
}
