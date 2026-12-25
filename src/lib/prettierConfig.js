import fsOperation from "fileSystem";
import picomatch from "picomatch/posix";
import Url from "utils/Url";
import parsePrettierConfig from "./prettierConfigParser";
import { foldersOf, pathInside } from "./projectFolders";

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
	for (const directory of foldersOf(uri)) {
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
