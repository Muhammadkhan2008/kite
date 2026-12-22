import fsOperation from "fileSystem";
import secrets, { SECRETS } from "lib/secrets";
import Url from "utils/Url";
import { envFileContent } from "./scripts";

const SERVERS_KEY = "kite.devTools.servers";

export const TOKEN_KINDS = [
	{
		id: "github",
		name: "GitHub",
		hint: "Personal access token (repo, read:org, workflow)",
		url: "https://github.com/settings/tokens",
	},
	{
		id: "docker",
		name: "Docker Hub",
		hint: "Access token from Docker Hub security settings",
		url: "https://app.docker.com/settings/personal-access-tokens",
		needsUser: true,
	},
	{
		id: "huggingface",
		name: "Hugging Face",
		hint: "Read token for model downloads",
		url: "https://huggingface.co/settings/tokens",
	},
	{
		id: "npm",
		name: "npm",
		hint: "Automation token for npm publish",
		url: "https://www.npmjs.com/settings/tokens",
	},
];

const listeners = new Set();
secrets.onLate(() => notify());

/**
 * Tokens and servers for the Dev Tools page. Like the AI keys, tokens are
 * encrypted by the phone and never go to settings.json or backups.
 */
export default {
	getToken,
	setToken,
	hasToken,
	tokenUser,
	servers,
	saveServer,
	removeServer,
	writeTokenFile,
	onChange,
	mask,
};

function parse(text, fallback) {
	try {
		return JSON.parse(text || "") ?? fallback;
	} catch {
		return fallback;
	}
}

function readTokens() {
	return parse(secrets.get(SECRETS.devTokens), {});
}

function getToken(kind) {
	return readTokens()[kind]?.token || "";
}

function tokenUser(kind) {
	return readTokens()[kind]?.user || "";
}

function hasToken(kind) {
	return !!getToken(kind);
}

function setToken(kind, token, user = "") {
	const tokens = readTokens();
	const value = String(token || "").trim();
	if (value) tokens[kind] = { token: value, user: String(user || "").trim() };
	else delete tokens[kind];
	void secrets.set(SECRETS.devTokens, JSON.stringify(tokens));
	notify();
}

function servers() {
	const list = parse(localStorage.getItem(SERVERS_KEY), []);
	return Array.isArray(list) ? list : [];
}

function saveServer(server) {
	const list = servers().filter((item) => item.name !== server.name);
	list.push(server);
	localStorage.setItem(SERVERS_KEY, JSON.stringify(list));
	notify();
}

function removeServer(name) {
	const list = servers().filter((item) => item.name !== name);
	localStorage.setItem(SERVERS_KEY, JSON.stringify(list));
	notify();
}

/**
 * Writes the token to a private file that the terminal script sources and
 * deletes, so it is never typed into the terminal or its history.
 * @returns {Promise<string>} path of the file inside Alpine
 */
async function writeTokenFile(kind) {
	const name = `kite-token-${Date.now()}.env`;
	await fsOperation(DATA_STORAGE).createFile(
		name,
		envFileContent(getToken(kind)),
	);
	return Url.join(DATA_STORAGE, name).replace(/^file:\/\//, "");
}

function mask(token) {
	if (!token) return "";
	if (token.length <= 8) return "••••";
	return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

function onChange(callback) {
	listeners.add(callback);
	return () => listeners.delete(callback);
}

function notify() {
	for (const callback of listeners) {
		try {
			callback();
		} catch (error) {
			console.error(error);
		}
	}
}
