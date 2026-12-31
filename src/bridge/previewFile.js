import servers from "runPanel/servers";
import { toTerminalPath } from "agent/workspace";
import { addedFolder } from "lib/openFolder";
import { locate } from "./places";

const FIRST_PORT = 5500;
const PATIENCE = 20_000;

/**
 * The address of an HTML file or of the index.html of a folder. Kite serves
 * its project, so a plain page or game needs no server of its own.
 * @param {string} path as programs in the terminal write it
 * @returns {Promise<string>}
 */
export default async function previewFile(path) {
	const place = await locate(path);
	const file = place.isFolder
		? await locate(`${path.replace(/\/+$/, "")}/index.html`).catch(() => {
				throw new Error(`${path} has no index.html`);
			})
		: place;
	if (!/\.(html?|svg)$/i.test(file.name)) {
		throw new Error(
			`${file.name} is not a page. Open it with open_file, or give an HTML file or the address of a server.`,
		);
	}
	const root = await locate(projectOf(file));
	const { server } = await servers.start({
		project: root.name,
		projectUrl: root.url,
		cwd: root.path,
		kind: "static",
		port: await portFor(root.url),
	});
	const until = Date.now() + PATIENCE;
	while (server.status === "starting" && Date.now() < until) {
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	if (server.status !== "ready") {
		throw new Error(`Kite could not serve ${root.path}: ${server.log.at(-1)}`);
	}
	const inside = file.path.slice(root.path.replace(/\/$/, "").length + 1);
	return `${server.url.replace(/\/$/, "")}/${inside.split("/").map(encodeURIComponent).join("/")}`;
}

/** The open project it is in, else its own folder. */
function projectOf({ path, url }) {
	const open = addedFolder
		.flatMap((folder) => [
			rootOf(path, url, folder.url),
			rootOf(path, path, toTerminalPath(folder.url)),
		])
		.filter(Boolean)
		.sort((a, b) => b.length - a.length);
	return open[0] || path.slice(0, path.lastIndexOf("/")) || "/";
}

/** The part of `path` that is the folder, when the file is inside of it. */
function rootOf(path, address, folder) {
	const start = folder?.replace(/\/+$/, "");
	if (!start || !address.startsWith(`${start}/`)) return "";
	return path.slice(0, path.length - (address.length - start.length));
}

/** The port that already serves this folder, or a free one. */
async function portFor(url) {
	const same = servers
		.forProject(url)
		.find(({ kind, status }) => kind === "static" && status === "ready");
	return same?.port || servers.freePort(FIRST_PORT);
}
