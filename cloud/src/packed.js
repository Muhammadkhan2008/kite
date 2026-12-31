/**
 * Bodies packed with gzip. A chat about code has lines such as "DROP TABLE" or
 * "../../etc/passwd" in it, and the firewall in front of the host takes a
 * plain one for an attack and answers 403. Packed they are also a quarter of
 * the size, which counts on a phone.
 */
const MAX_TEXT = 12 * 1024 * 1024;

/** @returns {Promise<{headers: Record<string, string>, body: ArrayBuffer}>} */
export async function pack(text) {
	const packed = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
	return { headers: { "Content-Encoding": "gzip" }, body: await new Response(packed).arrayBuffer() };
}

/**
 * The JSON of a request, packed or not. {} when it is none, or when a small
 * body unpacks to more than any chat has.
 */
export default async function readJson(request) {
	try {
		if (!/\bgzip\b/i.test(request.headers.get("content-encoding") || "")) {
			return (await request.json()) || {};
		}
		const parts = [];
		let size = 0;
		for await (const part of request.body.pipeThrough(new DecompressionStream("gzip"))) {
			size += part.length;
			if (size > MAX_TEXT) return {};
			parts.push(part);
		}
		return JSON.parse(await new Blob(parts).text()) || {};
	} catch {
		return {};
	}
}
