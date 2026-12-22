import native from "native/secretStore";

/** Everything that would let someone else act as the user. */
export const SECRETS = {
	providerKeys: "ai.byok.keys",
	devTokens: "kite.devTools.tokens",
	cloudSession: "kite.cloud.session",
};
const NAMES = Object.values(SECRETS);
const PATIENCE_MS = 4000;

/** The decrypted values, once the phone's secure storage answered. */
let values = null;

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
	let stored;
	try {
		stored = await withTimeout(native.read(NAMES));
	} catch (error) {
		console.warn("Secrets are not encrypted on this phone:", error);
		return;
	}
	values = new Map(Object.entries(stored || {}));
	for (const name of NAMES) {
		// Plain text is either from an older version or from a start when the
		// secure storage did not answer, so it is always the newer one.
		const plain = localStorage.getItem(name);
		if (plain !== null) await save(name, plain);
	}
}

/** @returns {string|null} */
export function get(name) {
	return values ? (values.get(name) ?? null) : localStorage.getItem(name);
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
	if (value) localStorage.setItem(name, value);
	else localStorage.removeItem(name);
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
