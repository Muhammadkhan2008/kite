import { createServer } from "node:http";

const MAX_BODY = 2 * 1024 * 1024;

/**
 * Serves a fetch-style handler with Node's http server.
 * @param {(request: Request) => Promise<Response>} app
 * @param {{port: number, host?: string}} options
 * @returns {Promise<import("node:http").Server>}
 */
export default function serve(app, { port, host = "127.0.0.1" }) {
	const server = createServer(async (req, res) => {
		try {
			const chunks = [];
			let size = 0;
			for await (const chunk of req) {
				size += chunk.length;
				if (size > MAX_BODY) {
					res.writeHead(413, { "Content-Type": "application/json" });
					res.end('{"error":{"message":"The request is too large for Kite Cloud."}}');
					return;
				}
				chunks.push(chunk);
			}
			const body = chunks.length ? Buffer.concat(chunks) : undefined;
			const request = new Request(`http://${host}:${port}${req.url}`, {
				method: req.method,
				headers: req.headers,
				body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
			});
			const response = await app(request);
			res.writeHead(response.status, Object.fromEntries(response.headers));
			res.end(Buffer.from(await response.arrayBuffer()));
		} catch {
			if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
			res.end('{"error":{"message":"Server error"}}');
		}
	});
	return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}
