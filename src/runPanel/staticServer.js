import fsOperation from "fileSystem";
import realPlace from "lib/realPlace";
import mimeType from "mime-types";
import intoHead from "preview/intoHead";
import problems from "preview/problems";
import refusal from "preview/refusal";
import { PROBLEM_ROUTE, reporterTag } from "preview/reporter";
import servedFile from "preview/servedFile";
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

	async function respond(server, request) {
		const { requestId, path, query } = request;
		const send = (data) =>
			server.send(
				requestId,
				data,
				() => {},
				() => {},
			);
		// The phone's server has decoded the path already.
		const relative = String(path || "/").replace(/^\/+/, "");
		const refused = refusal(request);
		if (refused) return refuse(refused);
		if (relative === PROBLEM_ROUTE) {
			problems.report(rootUrl, query);
			send({ status: 200, body: "" });
			return;
		}
		try {
			const found = await find(relative);
			if (found.isDirectory && relative && !relative.endsWith("/")) {
				// Without the slash, the page's own links would start one folder up.
				const to = `/${relative.split("/").map(encodeURIComponent).join("/")}/`;
				send({
					status: 302,
					body: "",
					headers: { Location: query ? `${to}?${query}` : to },
				});
				return;
			}
			const name = found.isDirectory
				? Url.join(relative, "index.html")
				: found.name;
			// Every app on the phone can ask: a link must not open the user's keys.
			const real = await realPlace(rootUrl, Url.join(rootUrl, name));
			const secret = refusal({ path: real });
			if (secret) return refuse(secret);
			await sendFile(name, send);
		} catch {
			onLog(`404 /${relative}`);
			send({ status: 404, body: "File not found" });
		}

		function refuse(reason) {
			onLog(`403 /${relative}: ${reason}`);
			send({ status: 403, body: reason });
		}
	}

	/** A file, a folder, or "about.html" when a page links to "about". */
	async function find(relative) {
		const stat = (name) =>
			fsOperation(name ? Url.join(rootUrl, name) : rootUrl).stat();
		try {
			return {
				isDirectory: (await stat(relative)).isDirectory,
				name: relative,
			};
		} catch (error) {
			if (!relative || Url.extname(relative)) throw error;
			await stat(`${relative}.html`);
			return { isDirectory: false, name: `${relative}.html` };
		}
	}

	async function sendFile(relative, send) {
		const url = Url.join(rootUrl, relative);
		const type = mimeType.lookup(relative) || "application/octet-stream";
		const headers = {
			"Content-Type": TEXT.test(type) ? `${type}; charset=utf-8` : type,
		};
		if (type !== "text/html") {
			send({ status: 200, path: await servedFile(url), headers });
			return;
		}
		problems.pageLoaded(rootUrl, relative);
		const page = await fsOperation(url).readFile("utf-8");
		const body = intoHead(page, reporterTag("kite-preview"));
		send({ status: 200, body, headers });
	}
}
