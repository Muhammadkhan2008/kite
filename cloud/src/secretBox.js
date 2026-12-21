/**
 * Encrypts provider API keys before they are stored (AES-256-GCM). The
 * secret (PROVIDER_KEY_SECRET, 32 bytes in base64) lives only in the
 * server's environment, so the database alone never reveals a key.
 * @param {string} secret
 */
export default function secretBox(secret) {
	const raw = secret ? Uint8Array.from(atob(secret), (char) => char.charCodeAt(0)) : null;
	const ready = raw?.length === 32;
	let key = null;
	return { ready, seal, open };

	async function cryptoKey() {
		if (!ready) throw new Error("PROVIDER_KEY_SECRET is not set on the server.");
		key ||= await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
		return key;
	}

	/** @param {string} text */
	async function seal(text) {
		const iv = crypto.getRandomValues(new Uint8Array(12));
		const data = await crypto.subtle.encrypt(
			{ name: "AES-GCM", iv },
			await cryptoKey(),
			new TextEncoder().encode(text),
		);
		return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
	}

	/** @param {string} sealed */
	async function open(sealed) {
		const [version, iv, data] = String(sealed || "").split(".");
		if (version !== "v1" || !iv || !data) throw new Error("A stored key cannot be read.");
		const plain = await crypto.subtle.decrypt(
			{ name: "AES-GCM", iv: fromBase64(iv) },
			await cryptoKey(),
			fromBase64(data),
		);
		return new TextDecoder().decode(plain);
	}
}

function toBase64(bytes) {
	return btoa(String.fromCharCode(...bytes));
}

function fromBase64(text) {
	return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}
