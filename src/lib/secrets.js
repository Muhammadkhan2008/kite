import native from "native/secretStore";

/** Everything that would let someone else act as the user. */
export const SECRETS = {
	providerKeys: "ai.byok.keys",
	devTokens: "kite.devTools.tokens",
	cloudSession: "kite.cloud.session",
	outsideKey: "kite.bridge.outside",
	outsideServers: "kite.mcp.servers",
	ftpLogins: "kite.ftp.logins",
	connectors: "kite.connectors",
};
const NAMES = Object.values(SECRETS);
/** These hold one entry per provider or service, as a JSON object. */
const TABLES = new Set([
	SECRETS.providerKeys,
	SECRETS.devTokens,
	SECRETS.outsideServers,
	SECRETS.ftpLogins,
	SECRETS.connectors,
]);
const PATIENCE_MS = 4000;
/** Kept in plain storage for a secret forgotten while it could not be erased. */
const GONE = "";

/** The decrypted values, once the phone's secure storage answered. */
let values = null;
const lateListeners = new Set();

/**
 * API keys, tokens and the Kite Cloud session. They are encrypted by the
 * phone (Android Keystore) and only held in memory while Kite runs. On a
 * phone without a working Keystore they stay in the app's private storage,
 * as before.
 */
export default {
	init,
	get,
	set,
	onLate,
	/** True when secrets on this phone are encrypted. */
	get encrypted() {
		return !!values;
	},
};

/**
 * Opens the secure storage and moves secrets of older versions into it.
 * Never throws and never blocks the start for long.
 */
export async function init() {
	const opening = native.read(NAMES).then(adopt);
	try {
		await withTimeout(opening);
	} catch (error) {
		console.warn("The phone's secure storage did not open:", error);
		// A slow phone may still answer: then the keys appear by themselves.
		opening.then(
			() => {
				for (const callback of lateListeners) callback();
			},
			() => {},
		);
	}
}

async function adopt(stored) {
	values = new Map(Object.entries(stored || {}));
	for (const name of NAMES) {
		// Plain text is either from an older version or from a time when the
		// secure storage did not answer, so it is always the newer one.
		const plain = localStorage.getItem(name);
		if (plain !== null) await save(name, merged(name, plain));
	}
}

/** A key added while the others could not be read joins them. */
function merged(name, plain) {
	if (plain === GONE) return null;
	const before = TABLES.has(name) && table(values.get(name));
	const added = before && table(plain);
	return added ? JSON.stringify({ ...before, ...added }) : plain;
}

function table(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** Calls back when the secrets became readable only after the start. */
export function onLate(callback) {
	lateListeners.add(callback);
}

/** @returns {string|null} */
export function get(name) {
	if (values) return values.get(name) ?? null;
	return localStorage.getItem(name) || null;
}

/**
 * Keeps a secret, or forgets it when the value is empty.
 * @param {string} name
 * @param {string|null} value
 * @returns {Promise<void>} settles when it is on disk; reading back works at once
 */
export function set(name, value) {
	if (values) return save(name, value);
	keepPlain(name, value);
	return Promise.resolve();
}

async function save(name, value) {
	if (value) values.set(name, value);
	else values.delete(name);
	try {
		if (value) await native.write(name, value);
		else await native.remove(name);
		localStorage.removeItem(name);
	} catch (error) {
		console.error("Could not save to the secure storage:", error);
		keepPlain(name, value);
	}
}

function keepPlain(name, value) {
	localStorage.setItem(name, value || GONE);
}

function withTimeout(promise) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error("The secure storage did not answer")),
			PATIENCE_MS,
		);
		promise.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}
