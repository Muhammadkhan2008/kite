import Url from "utils/Url";
import secrets, { SECRETS } from "./secrets";

/** Kite's own lists of addresses. Extensions look after theirs. */
const LISTS = [
	"storageList",
	"folders",
	"files",
	"recentFiles",
	"recentFolders",
	"fileBrowserState",
	"kite.project",
];
const ADDRESS = /(\bftp:\/\/[^\s/"@:]+):[^\s/"@]+(@[^\s/"?]+)/gi;

/**
 * Passwords of FTP servers, encrypted by the phone. An address goes into the
 * recent files, the clipboard and what the AI is told is open, so it names the
 * user only.
 */
export default { passwordOf, save, forget, takeFromAddresses };

/** @param {string} address of anything on the server */
function passwordOf(address) {
	return read()[loginOf(address)] || "";
}

/** @returns {Promise<void>} settles when it is on disk */
function save(address, password) {
	const login = loginOf(address);
	if (password === passwordOf(address)) return Promise.resolve();
	return write({ ...read(), [login]: password || undefined });
}

/**
 * Forgets the password of a server that was removed or changed.
 * @param {string} address
 * @param {{url: string}[]} storages those that are left
 */
function forget(address, storages) {
	const login = loginOf(address);
	if (!login || storages.some(({ url }) => loginOf(url) === login)) return;
	void save(address, "");
}

/** Addresses saved by older versions hold the password. */
async function takeFromAddresses() {
	const found = {};
	const changed = [];
	for (const list of LISTS) {
		const text = localStorage.getItem(list) || "";
		const clean = text.replace(ADDRESS, (address, start, end) => {
			found[loginOf(address)] = Url.decodeUrl(address).password;
			return start + end;
		});
		if (clean !== text) changed.push([list, clean]);
	}
	if (!changed.length) return;
	await write({ ...read(), ...found });
	for (const [list, clean] of changed) localStorage.setItem(list, clean);
}

function loginOf(address) {
	if (!/^ftp:/i.test(address || "")) return "";
	const { username, hostname, port } = Url.decodeUrl(address);
	return username ? `${username}@${hostname}:${port || 21}` : "";
}

function read() {
	try {
		return JSON.parse(secrets.get(SECRETS.ftpLogins)) || {};
	} catch {
		return {};
	}
}

function write(logins) {
	const text = JSON.stringify(logins);
	return secrets.set(SECRETS.ftpLogins, text === "{}" ? null : text);
}
