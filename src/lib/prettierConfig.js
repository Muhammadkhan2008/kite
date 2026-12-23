import fsOperation from "fileSystem";
import picomatch from "picomatch/posix";
import Url from "utils/Url";
import parsePrettierConfig from "./prettierConfigParser";

const CONFIG_FILENAMES = [
	".prettierrc",
	".prettierrc.json",
	".prettierrc.json5",
	".prettierrc.yaml",
	".prettierrc.yml",
	".prettierrc.toml",
	".prettierrc.js",
	".prettierrc.cjs",
	".prettierrc.mjs",
	".prettierrc.config.cjs",
	".prettierrc.config.mjs",
	".prettier.config.js",
	".prettier.config.cjs",
	".prettier.config.mjs",
	"prettier.config.json",
	"prettier.config.js",
	"prettier.config.cjs",
	"prettier.config.mjs",
	"package.json",
];

/**
 * The Prettier settings of the project a file belongs to.
 * @param {string} [uri] address of the file
 * @returns {Promise<object|null>}
 */
export default async function loadProjectConfig(uri) {
	if (!uri) return null;
	for (const directory of collectCandidateDirectories(
		uri,
		findProjectRoot(uri),
	)) {
		const config = await readConfig(directory);
		if (config) return optionsFor(config, pathInside(directory, uri));
	}
	return null;
}

async function readConfig(directory) {
	// One list instead of one question per name: each takes a while on a server.
	const entries = await fsOperation(directory)
		.lsDir()
		.catch(() => []);
	const names = new Set(entries.map((entry) => entry.name));
	for (const name of CONFIG_FILENAMES) {
		if (!names.has(name)) continue;
		const file = fsOperation(Url.join(directory, name));
		const config = parsePrettierConfig(name, await file.readFile("utf8"));
		if (config) return config;
	}
	return null;
}

/** The settings with those that count for this file only. */
function optionsFor({ overrides, ...options }, path) {
	for (const it of Array.isArray(overrides) ? overrides : []) {
		if (matches(path, it.files) && !matches(path, it.excludeFiles)) {
			Object.assign(options, it.options);
		}
	}
	return options;
}

function matches(path, patterns = []) {
	return [patterns].flat().some((pattern) =>
		picomatch.isMatch(path, String(pattern), {
			dot: true,
			matchBase: !String(pattern).includes("/"),
		}),
	);
}

function pathInside(directory, uri) {
	const path = uri.slice(normalizePath(directory).length + 1);
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

function findProjectRoot(uri) {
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

function collectCandidateDirectories(fileUri, projectRoot) {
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
