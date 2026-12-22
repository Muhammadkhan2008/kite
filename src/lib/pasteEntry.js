import fsOperation from "fileSystem";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import copyEntry from "utils/copyEntry";
import deleteEntry from "utils/deleteEntry";
import { isExcludedFileOperationPath } from "utils/fileOperationExclusions";
import freeName from "utils/freeName";
import isTermux from "utils/isTermux";
import replaceEntry from "utils/replaceEntry";
import Uri from "utils/Uri";
import Url from "utils/Url";
import appSettings from "./settings";

/**
 * Puts a copied or cut file or folder into a folder, for the explorer and the
 * file browser.
 * @param {string} url
 * @param {string} dir
 * @param {object} options
 * @param {boolean} options.isDirectory
 * @param {boolean} [options.cut] the original goes away
 * @param {string} [options.name]
 * @returns {Promise<{url: string|null, skipped?: boolean, replaced?: string}>}
 * the new url, or null when nothing was pasted
 */
export default async function pasteEntry(
	url,
	dir,
	{ isDirectory, cut = false, name = Url.basename(url) },
) {
	const excludePatterns =
		!cut && appSettings.value.useFileOperationExclusions
			? appSettings.value.excludeFolders
			: [];
	const isNear = getConnectionKey(url) === getConnectionKey(dir);
	const target = Url.join(dir, name);

	// First, so that an entry which is not copied never replaces anything.
	if (isExcludedFileOperationPath(url, excludePatterns)) {
		return { url: null, skipped: true };
	}
	if (isDirectory && Url.isSameOrDescendant(dir, url)) {
		alert(strings.warning, strings["cannot paste folder into itself"]);
		return { url: null };
	}
	if (Url.areSame(url, target)) return cut ? { url } : { url: await twin() };
	if (!(await fsOperation(target).exists())) return { url: await transfer() };
	if (Url.isSameOrDescendant(url, target)) {
		alert(strings.warning, `"${name}" cannot be replaced by a part of itself.`);
		return { url: null };
	}
	const confirmation = await confirm(
		strings.warning,
		strings["file already exists force named"].replace("{name}", () => name),
	);
	if (!confirmation) return { url: null };
	return { url: await replace(), replaced: target };

	/** A copy next to the original: "notes 2.txt". */
	async function twin() {
		const ending = isDirectory ? "" : Url.extname(name) || "";
		const base = name.slice(0, name.length - ending.length);
		return copy(await freeName(dir, base, ending));
	}

	async function transfer() {
		const canMove = !(isDirectory && isTerminal(url));
		if (cut && isNear && canMove) return fsOperation(url).moveTo(dir);
		const made = await copy(name);
		if (made && cut) await deleteEntry(url, isDirectory);
		return made;
	}

	/** Deletes the original last: a move that stops halfway would lose files. */
	async function replace() {
		const made = await replaceEntry(target, () => copy(name));
		if (made && cut) await deleteEntry(url, isDirectory);
		return made;
	}

	async function copy(newName) {
		if (isNear && newName === Url.basename(url) && !excludePatterns.length) {
			return fsOperation(url).copyTo(dir);
		}
		const options = { name: newName, excludePatterns };
		return (await copyEntry(url, dir, options)).url;
	}
}

/** Terminal apps share their files, but cannot move a folder in one go. */
function isTerminal(url) {
	const app = globalThis.BuildInfo?.packageName || "com.kite.editor";
	return isTermux(url) || url.startsWith(`content://${app}.documents/tree/`);
}

/**
 * The connection a url belongs to. A storage can only move or copy inside
 * itself, for example on one server or on one memory card.
 */
function getConnectionKey(url) {
	const { url: parsedUrl } = Url.parse(url);
	const protocol = Url.getProtocol(parsedUrl);

	if (!protocol || protocol === "file:") return "file:";

	if (protocol === "content:") {
		try {
			return `content:${Uri.parse(parsedUrl).rootUri}`;
		} catch (error) {
			return parsedUrl;
		}
	}

	const { username, hostname, port } = Url.decodeUrl(parsedUrl);
	return `${protocol}//${username || ""}@${hostname}:${port || ""}`;
}
