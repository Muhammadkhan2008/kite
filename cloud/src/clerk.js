/**
 * Clerk sign-in for Kite Cloud. The phone never talks to Clerk: it shows a
 * link to this server's /signin page, the user signs in there with Clerk,
 * and the page sends Clerk's short-lived session token back here once, to
 * approve the phone's code. Only the public key list (JWKS) is needed to
 * check that token, so no Clerk secret key is stored.
 */

const JWKS_TTL = 60 * 60 * 1000;
/** A new key at Clerk is rare; a forged key id is not worth a request. */
const JWKS_PAUSE = 30 * 1000;
const SKEW = 10;

/**
 * @param {{publishableKey: string, origin: string, fetch?: typeof fetch, now?: () => number}} options
 */
export default function clerkAuth({ publishableKey, origin, fetch: send = fetch, now = Date.now }) {
	const frontendApi = frontendApiOf(publishableKey);
	const issuer = `https://${frontendApi}`;
	let keys = null;
	let fetchedAt = 0;

	return { frontendApi, verify };

	/**
	 * @param {string} token a Clerk session token
	 * @returns {Promise<{userId: string, email: string}>} email: "" when Clerk does not send a verified one
	 */
	async function verify(token) {
		const parts = String(token || "").split(".");
		if (parts.length !== 3) throw new Error("Not a Clerk session token.");
		const header = decodeJson(parts[0]);
		const payload = decodeJson(parts[1]);
		if (header.alg !== "RS256") throw new Error("Unexpected token type.");
		const key = await keyFor(header.kid);
		const ok = await crypto.subtle.verify(
			"RSASSA-PKCS1-v1_5",
			key,
			base64urlBytes(parts[2]),
			new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
		);
		if (!ok) throw new Error("The sign-in could not be checked.");
		const seconds = now() / 1000;
		if (payload.iss !== issuer) throw new Error("The sign-in is from another app.");
		if (!(payload.exp > seconds - SKEW)) throw new Error("The sign-in has expired. Try again.");
		if (payload.nbf && payload.nbf > seconds + SKEW) throw new Error("The sign-in is not valid yet.");
		if (payload.azp && origin && payload.azp !== origin) {
			throw new Error("The sign-in came from another site.");
		}
		if (!payload.sub) throw new Error("The sign-in has no user.");
		const email = String(payload.email_verified) === "false" ? "" : String(payload.email || "");
		return { userId: payload.sub, email };
	}

	async function keyFor(kid) {
		const wait = keys?.has(kid) ? JWKS_TTL : JWKS_PAUSE;
		if (!keys || now() - fetchedAt > wait) await loadKeys();
		const key = keys.get(kid);
		if (!key) throw new Error("The sign-in key is unknown.");
		return key;
	}

	async function loadKeys() {
		const response = await send(`${issuer}/.well-known/jwks.json`);
		if (!response.ok) throw new Error("Clerk could not be reached. Try again.");
		const { keys: list = [] } = await response.json();
		const next = new Map();
		for (const jwk of list) {
			if (jwk.kty !== "RSA" || !jwk.kid) continue;
			next.set(
				jwk.kid,
				await crypto.subtle.importKey(
					"jwk",
					{ kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
					{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
					false,
					["verify"],
				),
			);
		}
		keys = next;
		fetchedAt = now();
	}
}

/** pk_test_… / pk_live_… hold the Frontend API host, base64 encoded, ending in "$". */
export function frontendApiOf(publishableKey) {
	const match = /^pk_(test|live)_([A-Za-z0-9+/=_-]+)$/.exec(String(publishableKey || ""));
	if (!match) throw new Error("CLERK_PUBLISHABLE_KEY is not a Clerk publishable key.");
	const host = new TextDecoder().decode(base64urlBytes(match[2])).replace(/\$$/, "");
	if (!/^[a-z0-9.-]+$/.test(host)) throw new Error("CLERK_PUBLISHABLE_KEY is not valid.");
	return host;
}

function decodeJson(part) {
	try {
		return JSON.parse(new TextDecoder().decode(base64urlBytes(part)));
	} catch {
		throw new Error("Not a Clerk session token.");
	}
}

function base64urlBytes(text) {
	const plain = text.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
	const binary = atob(plain + "=".repeat((4 - (plain.length % 4)) % 4));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
