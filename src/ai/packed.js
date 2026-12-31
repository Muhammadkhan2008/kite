/**
 * A request for Kite Cloud with its body packed. The firewall in front of its
 * host takes code in a chat ("DROP TABLE", "../../etc/passwd") for an attack
 * and answers 403 with a page the app may not even read.
 * @param {RequestInit} init body: text
 * @returns {Promise<RequestInit>}
 */
export default async function packed(init) {
	if (typeof CompressionStream !== "function") return init;
	const body = new Blob([init.body])
		.stream()
		.pipeThrough(new CompressionStream("gzip"));
	return {
		...init,
		headers: { ...init.headers, "content-encoding": "gzip" },
		// Not the stream itself: a request that is sent again needs it twice.
		body: await new Response(body).arrayBuffer(),
	};
}
