import settingsPage from "components/settingsPage";
import toast from "components/toast";
import catalogue from "connectors/catalogue";
import connectors from "connectors/index";
import logoOf from "connectors/logo";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import multiPrompt from "dialogs/multiPrompt";
import select from "dialogs/select";

const CONNECTED = "connected:";
const ADD = "add:";
const TOKEN = [{ key: "token", label: "Token" }];

/** The page that is open now. */
let shown = null;

/** Settings › AI Agent › Connectors: the user's accounts at other services. */
export default function connectorSettings() {
	const connected = connectors.list();
	const has = new Set(connected.map(({ id }) => id));
	const items = [
		...connected.map(({ id, name, connector }) => ({
			key: `${CONNECTED}${id}`,
			text: name,
			info: connector.about,
			value: "Connected",
			image: logoOf(id.split(":")[0]),
			chevron: true,
			category: "Connected",
		})),
		...catalogue
			.filter(({ id }) => !has.has(id))
			.map(({ id, name, about }) => ({
				key: `${ADD}${id}`,
				text: name,
				info: about,
				image: logoOf(id),
				chevron: true,
				category: "Connect with your own token",
			})),
	];
	shown?.hide();
	const page = settingsPage("Connectors", items, onItem, undefined, {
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
	if (key.startsWith(ADD)) {
		return start(catalogue.find(({ id }) => id === key.slice(ADD.length)));
	}
	const connection = connectors.get(key.slice(CONNECTED.length));
	if (connection) await menu(connection);
}

async function menu({ id, name, connector, values }) {
	const choice = await select(name, [
		["check", "Check it"],
		["edit", "Change the login"],
		["remove", "Disconnect"],
	]).catch(() => null);
	if (choice === "check") return connect(connector, values);
	if (choice === "edit") return ask(connector, values, id);
	if (choice !== "remove") return;
	const question = `Disconnect "${name}"? Kite forgets the token. To make it useless everywhere, delete it at ${name} too.`;
	if (!(await confirm("Disconnect", question))) return;
	await connectors.disconnect(id);
	reopen();
}

async function start(connector) {
	const { name, tokenUrl, tokenHelp } = connector;
	if (!tokenUrl) return ask(connector);
	const choice = await select(`${name}: ${tokenHelp}`, [
		["have", "I have it"],
		["get", `Open ${new URL(tokenUrl).host} to make one`],
	]).catch(() => null);
	if (choice === "get") system.openInBrowser(tokenUrl);
	if (choice) await ask(connector);
}

async function ask(connector, values = {}, before) {
	const fields = connector.fields || TOKEN;
	const answer = await multiPrompt(
		connector.name,
		fields.map(({ key, label, hint, isOpen }) => ({
			id: key,
			type: isOpen ? "text" : "password",
			placeholder: hint ? `${label}: ${hint}` : label,
			value: isOpen ? values[key] || "" : "",
			required: true,
		})),
	).catch(() => null);
	if (answer) await connect(connector, answer, before);
}

async function connect(connector, values, before) {
	const stop = new AbortController();
	loader.create(connector.name, "Checking the login…", {
		timeout: 3000,
		oncancel: () => stop.abort(),
	});
	let problem = "";
	try {
		const id = await connectors.connect(connector, values, stop.signal);
		if (before && before !== id) await connectors.disconnect(before);
	} catch (error) {
		problem = error.message;
	}
	loader.destroy();
	if (stop.signal.aborted) return;
	if (problem) {
		const $text = document.createElement("div");
		$text.textContent = problem;
		return alert(connector.name, $text.innerHTML);
	}
	toast(`${connector.name} is connected. The agent can use it now`);
	reopen();
}

function reopen() {
	if (shown) connectorSettings();
}
