import Url from "utils/Url";
import { pathInside } from "./projectFolders";

/**
 * Where a file of a project really is: a project from someone else can hold a
 * link that leads to the user's keys.
 * @param {string} folder the project's address
 * @param {string} url a file in it, which may not exist yet
 * @returns {Promise<string>} its path from the project; it starts with ".."
 * when it leads out. Rejects for a link that leads nowhere.
 */
export default function realPlace(folder, url) {
	const isLocal = Url.getProtocol(url) === "file:";
	// Only the phone's own files can be links to other places on the phone.
	if (!isLocal || !globalThis.system?.realPlace) {
		return Promise.resolve(pathInside(folder, url));
	}
	return new Promise((resolve, reject) => {
		system.realPlace(Url.safe(folder), Url.safe(url), resolve, (message) =>
			reject(new Error(message)),
		);
	});
}
