import Url from "utils/Url";

/** The path of a file below one of its folders. */
export function pathInside(directory, uri) {
	const path = uri.slice(normalizePath(directory).length + 1);
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

/** The open folder a file is in, the innermost one, or null. */
export function findProjectRoot(uri) {
	const folders = Array.isArray(globalThis.addedFolder)
		? globalThis.addedFolder
		: [];
	const target = normalizePath(uri);
	let match = null;
	let matchLength = -1;

	for (const folder of folders) {
		const folderUrl = folder?.url;
		if (!folderUrl) continue;
		const normalized = normalizePath(folderUrl);
		if (!normalized) continue;
		if (target === normalized || target.startsWith(`${normalized}/`)) {
			if (normalized.length > matchLength) {
				match = folderUrl;
				matchLength = normalized.length;
			}
		}
	}

	return match;
}

/**
 * The folders whose settings can count for a file: its own one first, then up
 * to the open project.
 * @param {string} fileUri
 * @returns {string[]}
 */
export function foldersOf(fileUri) {
	const projectRoot = findProjectRoot(fileUri);
	const directories = [];
	const visited = new Set();
	let currentDir = safeDirname(fileUri);

	while (currentDir) {
		const normalized = normalizePath(currentDir);
		if (visited.has(normalized)) break;
		directories.push(currentDir);
		visited.add(normalized);
		if (projectRoot && pathsAreSame(currentDir, projectRoot)) break;
		const parent = safeDirname(currentDir);
		if (!parent || parent === currentDir) break;
		currentDir = parent;
	}

	if (
		projectRoot &&
		!directories.some((dir) => pathsAreSame(dir, projectRoot))
	) {
		directories.push(projectRoot);
	}

	return directories;
}

function safeDirname(path) {
	try {
		return Url.dirname(path);
	} catch (_) {
		return null;
	}
}

function normalizePath(path) {
	let result = String(path || "").replace(/\\/g, "/");
	while (result.length > 1 && result.endsWith("/")) {
		const prefix = result.slice(0, -1);
		if (/^[a-z]+:\/{0,2}$/i.test(prefix)) break;
		result = prefix;
	}
	return result;
}

function pathsAreSame(a, b) {
	if (!a || !b) return false;
	return normalizePath(a) === normalizePath(b);
}
