import fsOperation from "fileSystem";
import Url from "utils/Url";

/**
 * @typedef {object} ProjectTask
 * @property {string} command shell command
 * @property {string} label what the user sees
 * @property {number} [port] set for tasks that start a server: the port it
 * is expected to listen on, which the Run panel watches
 * @property {"static"|"server"} [kind]
 */

/**
 * Finds what a project folder can run. Servers carry the port they normally
 * use, so the Run panel can own them instead of a loose terminal tab.
 * @param {string} folderUrl
 * @returns {Promise<ProjectTask[]>}
 */
export default async function detectTasks(folderUrl) {
	const tasks = [];
	const has = (name) =>
		fsOperation(Url.join(folderUrl, name))
			.exists()
			.catch(() => false);
	if (await has("package.json")) {
		try {
			const pkg = await fsOperation(
				Url.join(folderUrl, "package.json"),
			).readFile("json");
			for (const [name, body] of Object.entries(pkg.scripts || {})) {
				const command = `npm run ${name}`;
				const port = serverPort(name, String(body));
				tasks.push(
					port
						? { command, label: command, port, kind: "server" }
						: { command, label: command },
				);
			}
		} catch (error) {
			console.error(error);
		}
		tasks.push({ command: "npm install", label: "npm install" });
	}
	if (await has("main.py")) {
		tasks.push({ command: "python3 main.py", label: "python3 main.py" });
	}
	if (await has("app.py")) {
		tasks.push({
			command: "python3 app.py",
			label: "python3 app.py (server on :5000)",
			port: 5000,
			kind: "server",
		});
	}
	if (await has("requirements.txt")) {
		tasks.push({
			command: "pip install -r requirements.txt",
			label: "pip install -r requirements.txt",
		});
	}
	if (await has("index.html")) {
		tasks.push({
			command: "",
			label: "Static site on :8080",
			port: 8080,
			kind: "static",
		});
	}
	if (await has("go.mod"))
		tasks.push({ command: "go run .", label: "go run ." });
	if (await has("Cargo.toml")) {
		tasks.push({ command: "cargo run", label: "cargo run" });
	}
	if (await has("Makefile")) tasks.push({ command: "make", label: "make" });
	if (
		(await has("kite-app.json")) ||
		(await has("AndroidManifest.xml")) ||
		(await has("app/src/main/AndroidManifest.xml"))
	) {
		tasks.push(
			{ command: "kite-apk install", label: "Android app: build and install" },
			{ command: "kite-apk build", label: "Android app: build the APK" },
		);
	}
	return tasks;
}

/** The usual port of an npm script that starts a dev server, else 0. */
export function serverPort(name, body) {
	if (
		!/^(dev|start|serve|preview)$/.test(name) &&
		!/\b(vite|next|serve|http-server|webpack serve|astro|nuxt)\b/.test(body)
	) {
		return 0;
	}
	const explicit = body.match(/(?:--port[ =]|-p\s+|PORT=)(\d{2,5})/);
	if (explicit) return Number(explicit[1]);
	if (/\bvite\b/.test(body)) return /\bpreview\b/.test(body) ? 4173 : 5173;
	if (/\bastro\b/.test(body)) return 4321;
	if (/\bhttp-server\b/.test(body)) return 8080;
	return 3000;
}
