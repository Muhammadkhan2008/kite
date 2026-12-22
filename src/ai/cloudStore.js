import secrets, { SECRETS } from "lib/secrets";

const STATUS = "kite.cloud.status";
const ACCOUNT = "kite.cloud.account";
const SEEN = "kite.cloud.announcement.seen";

const listeners = new Set();
secrets.onLate(() => notify());

/**
 * What the app remembers about Kite Cloud on this device: the session
 * (encrypted by the phone, like provider keys), the server's last status and
 * the account's plan, models and use.
 */
export default {
	/**
	 * The sign-in, only for the server it was made on: another server address
	 * never gets this one's token.
	 * @param {string} server
	 * @returns {{token: string, login: string}|null}
	 */
	session(server) {
		const value = parse(secrets.get(SECRETS.cloudSession));
		if (!value?.token) return null;
		return value.server && value.server !== server ? null : value;
	},
	saveSession(session) {
		void secrets.set(SECRETS.cloudSession, JSON.stringify(session));
		notify();
	},
	forgetSession() {
		void secrets.set(SECRETS.cloudSession, null);
		localStorage.removeItem(ACCOUNT);
		notify();
	},
	get status() {
		return read(STATUS) || {};
	},
	set status(value) {
		write(STATUS, value);
	},
	/** @returns {{plan?: object, models?: Array<{id: string, label: string}>, usage?: object}} */
	get account() {
		return read(ACCOUNT) || {};
	},
	set account(value) {
		write(ACCOUNT, value);
	},
	get seenAnnouncement() {
		return localStorage.getItem(SEEN) || "";
	},
	set seenAnnouncement(text) {
		localStorage.setItem(SEEN, text);
		notify();
	},
	/** Calls back when any of it changes. @returns {() => void} stop */
	onChange(callback) {
		listeners.add(callback);
		return () => listeners.delete(callback);
	},
};

function read(key) {
	return parse(localStorage.getItem(key));
}

function parse(text) {
	try {
		return JSON.parse(text || "null");
	} catch {
		return null;
	}
}

function write(key, value) {
	const text = JSON.stringify(value);
	if (localStorage.getItem(key) === text) return;
	localStorage.setItem(key, text);
	notify();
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
