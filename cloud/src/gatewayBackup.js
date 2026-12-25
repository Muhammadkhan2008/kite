import { bad, json } from "./admin.js";

/**
 * Keeps ApiDoct's settings through its restarts. A free host gives it an
 * empty disk at every start, so it sends its database here, encrypted with
 * a key only it has, and fetches it again when it starts.
 *
 *   APIDOCT_BACKUP_TOKEN   what it sends as Bearer token
 * @param {{store: any, env: Record<string, string>, now: () => number}} deps
 */
export default function gatewayBackup({ store, env, now }) {
	return async function handle(request) {
		const expected = env.APIDOCT_BACKUP_TOKEN || "";
		const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1] || "";
		if (expected.length < 32 || !(await isSame(given, expected))) return bad("Not allowed", 401);
		if (!store.saveGatewayBackup) return bad("This storage keeps no copies", 404);
		if (request.method === "GET") return read();
		if (request.method === "PUT") return write(request);
		return bad("Not found", 404);
	};

	async function read() {
		const data = await store.readGatewayBackup();
		if (!data) return bad("No copy yet", 404);
		return new Response(data, {
			headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" },
		});
	}

	/** During a deploy two of them run: the older one must not win. */
	async function write(request) {
		const startedAt = Number(request.headers.get("x-backup-started-at"));
		if (!Number.isSafeInteger(startedAt) || startedAt <= 0) return bad("X-Backup-Started-At is missing");
		const data = new Uint8Array(await request.arrayBuffer());
		if (!data.length) return bad("The copy is empty");
		const isSaved = await store.saveGatewayBackup({ startedAt, savedAt: now(), data });
		return isSaved ? json({ ok: true }) : bad("A newer ApiDoct has saved its copy", 409);
	}
}

/** Compares digests, so the time says nothing about the token. */
async function isSame(given, expected) {
	const digest = async (text) =>
		new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
	const [a, b] = await Promise.all([digest(given), digest(expected)]);
	return a.reduce((difference, byte, index) => difference | (byte ^ b[index]), 0) === 0;
}
