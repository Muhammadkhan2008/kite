import fsOperation from "fileSystem";
import {
	parseEditorConfig,
	rulesFor,
	toOptions,
} from "utils/editorConfigRules";
import Url from "utils/Url";
import { findProjectRoot, foldersOf, pathInside } from "./projectFolders";

export const NAME = ".editorconfig";
/** Many files of a folder are opened in a row; a server answers slowly. */
const FRESH = 10_000;
const known = new Map();

/**
 * Looks up what the project's .editorconfig says about an open file, and keeps
 * it as `file.editorConfig`.
 * @param {import("./editorFile").default} file
 */
export async function readEditorConfig(file) {
	const { uri } = file;
	try {
		file.editorConfig = uri ? await optionsFor(uri) : null;
	} catch (error) {
		console.error(error);
	}
}

/** The next question reads the files again. */
export function forgetEditorConfigs() {
	known.clear();
}

/**
 * The text as .editorconfig wants it to be saved.
 * @param {string} text
 * @param {{trimsLines?: boolean, endsWithBreak?: boolean}} [rules]
 */
export function tidyText(text, { trimsLines, endsWithBreak } = {}) {
	const tidy = trimsLines ? text.replace(/(?<![ \t])[ \t]+$/gm, "") : text;
	return endsWithBreak && tidy && !tidy.endsWith("\n") ? `${tidy}\n` : tidy;
}

/** Only for files of an open project: nobody else's folders are searched. */
async function optionsFor(uri) {
	if (!findProjectRoot(uri)) return null;
	const found = [];
	for (const folder of foldersOf(uri)) {
		const config = await configIn(folder);
		if (!config) continue;
		found.unshift(rulesFor(config, pathInside(folder, uri)));
		if (config.isRoot) break;
	}
	return found.length ? toOptions(Object.assign({}, ...found)) : null;
}

function configIn(folder) {
	const last = known.get(folder);
	if (last && Date.now() - last.at < FRESH) return last.config;
	const config = read(Url.join(folder, NAME));
	known.set(folder, { at: Date.now(), config });
	return config;
}

async function read(url) {
	const file = fsOperation(url);
	if (!(await file.exists())) return null;
	return parseEditorConfig(await file.readFile("utf8"));
}
