import fsOperation from "fileSystem";
import mimeType from "mime-types";
import intoHead from "preview/intoHead";
import problems from "preview/problems";
import { PROBLEM_ROUTE, reporterTag } from "preview/reporter";
import hasTraversalSegment from "utils/hasTraversalSegment";
import Url from "utils/Url";

const TEXT =
	/^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg)/;

/**
 * Serves a project folder over 127.0.0.1 with the app's own HTTP server, so
 * a static preview needs nothing installed in Alpine (no Python).
 * Returns a handle shaped like a background process: `done` resolves when
 * the server stops, `stop()` stops it.
 * @param {string} rootUrl the project folder (file:// or content://)
 * @param {number} port
 * @param {(line: string) => void} onLog
 * @returns {Promise<{id: string, done: Promise<number>, stop: () => Promise<boolean>}>}
 */
export default function startStaticServer(rootUrl, port, onLog) {
	if (typeof globalThis.CreateServer !== "function") {
		return Promise.reject(
			new Error("This device has no built-in preview server."),
		);
	}
	let finish;
	const done = new Promise((resolve) => {
		finish = resolve;
	});
	return new Promise((resolve, reject) => {
		let started = false;
		const server = CreateServer(
			port,
			() => {
				started = true;
				onLog(`Serving ${rootUrl} on 127.0.0.1:${port} (UTF-8)`);
				resolve({ id: `static:${port}`, done, stop });
			},
			(error) => {
				if (!started) {
					reject(
						Object.assign(
							new Error(
								`Could not open port ${port}: ${error?.message || error}`,
							),
							{ code: "port-busy", port },
						),
					);
				} else onLog(`Server error: ${error?.message || error}`);
			},
		);
		server.setOnRequestHandler((request) => respond(server, request));

		function stop() {
			return new Promise((settle) => {
				server.stop(
					() => {
						finish(0);
						settle(true);
					},
					() => settle(false),
				);
			});
		}
	});

	async function respond(server, { requestId, path, query }) {
		const send = (data) =>
			server.send(
				requestId,
				data,
				() => {},
				() => {},
			);
		const raw = String(path || "/").split(/[?#]/)[0];
		let relative;
		try {
			relative = decodeURIComponent(raw).replace(/^\/+/, "");
		} catch {
			send({ status: 400, body: "Bad path" });
			return;
		}
		if (relative === PROBLEM_ROUTE) {
			problems.report(rootUrl, query);
			send({ status: 200, body: "" });
			return;
		}
		if (hasTraversalSegment(relative)) {
			send({ status: 403, body: "Forbidden" });
			return;
		}
		try {
			let url = relative ? Url.join(rootUrl, relative) : rootUrl;
			const stat = await fsOperation(url).stat();
			if (stat.isDirectory) {
				url = Url.join(url, "index.html");
				relative = Url.join(relative || "", "index.html");
			}
			const type = mimeType.lookup(relative) || "application/octet-stream";
			const header = TEXT.test(type) ? `${type}; charset=utf-8` : type;
			if (type === "text/html") {
				problems.pageLoaded(rootUrl, relative);
				const page = await fsOperation(url).readFile("utf-8");
				const body = intoHead(page, reporterTag("kite-preview"));
				send({ status: 200, body, headers: { "Content-Type": header } });
				return;
			}
			if (/^file:/.test(url)) {
				send({ status: 200, path: url, headers: { "Content-Type": header } });
				return;
			}
			const data = await fsOperation(url).readFile(
				TEXT.test(type) ? "utf-8" : undefined,
			);
			if (typeof data === "string") {
				send({ status: 200, body: data, headers: { "Content-Type": header } });
				return;
			}
			const name = `kite-static-${Date.now()}-${Url.basename(relative)}`;
			await fsOperation(CACHE_STORAGE).createFile(name, data);
			send({
				status: 200,
				path: Url.join(CACHE_STORAGE, name),
				headers: { "Content-Type": header },
			});
		} catch {
			onLog(`404 /${relative}`);
			send({ status: 404, body: "File not found" });
		}
	}
}
