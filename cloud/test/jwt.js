/** Clerk-like RS256 session tokens for tests. */

export async function keys() {
	const pair = await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	);
	const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
	return { pair, jwk: { ...jwk, kid: "k1", use: "sig" } };
}

function b64url(data) {
	const text = typeof data === "string" ? data : String.fromCharCode(...new Uint8Array(data));
	return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function token(pair, claims, kid = "k1") {
	const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
	const body = b64url(JSON.stringify(claims));
	const sig = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		pair.privateKey,
		new TextEncoder().encode(`${head}.${body}`),
	);
	return `${head}.${body}.${b64url(sig)}`;
}

