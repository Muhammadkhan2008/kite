import { getDocText } from "cm/editorUtils";
import fileIndentation from "cm/fileIndentation";
import { getFormatAsMode } from "cm/modelist";
import replaceText from "cm/replaceText";
import toast from "components/toast";
import appSettings from "lib/settings";
import prettierPluginBabel from "prettier/plugins/babel";
import prettierPluginEstree from "prettier/plugins/estree";
import prettierPluginGraphql from "prettier/plugins/graphql";
import prettierPluginHtml from "prettier/plugins/html";
import prettierPluginMarkdown from "prettier/plugins/markdown";
import prettierPluginPostcss from "prettier/plugins/postcss";
import prettierPluginTypescript from "prettier/plugins/typescript";
import prettierPluginYaml from "prettier/plugins/yaml";
import prettier from "prettier/standalone";
import loadProjectConfig from "./prettierConfig";

const PRETTIER_PLUGINS = [
	prettierPluginEstree,
	prettierPluginBabel,
	prettierPluginHtml,
	prettierPluginMarkdown,
	prettierPluginPostcss,
	prettierPluginTypescript,
	prettierPluginYaml,
	prettierPluginGraphql,
];

/**
 * Supported parser mapping keyed by CodeMirror mode name
 * @type {Record<string, string>}
 */
const MODE_TO_PARSER = {
	angular: "angular",
	gfm: "markdown",
	css: "css",
	graphql: "graphql",
	html: "html",
	json: "json",
	json5: "json",
	jsx: "babel",
	less: "less",
	markdown: "markdown",
	md: "markdown",
	mdx: "mdx",
	scss: "scss",
	styled_jsx: "babel",
	typescript: "typescript",
	tsx: "typescript",
	jsonc: "json",
	yaml: "yaml",
	yml: "yaml",
	vue: "vue",
	javascript: "babel",
};

export async function formatActiveFileWithPrettier() {
	const file = editorManager?.activeFile;
	const editor = editorManager?.editor;
	if (!file || file.type !== "editor" || !editor) return false;

	const modeName = (file.currentMode || "text").toLowerCase();
	const formatAs = getFormatAsMode(modeName);
	const parser =
		getParserForMode(modeName) || (formatAs && getParserForMode(formatAs));
	if (!parser) {
		toast("Prettier does not support this file type yet");
		return false;
	}

	const doc = editor.state.doc;
	const source = getDocText(doc);
	const filepath = file.uri || file.filename || "";
	try {
		const config = await resolvePrettierConfig(file);
		const formatted = await prettier.format(source, {
			...config,
			parser,
			plugins: PRETTIER_PLUGINS,
			filepath,
			overrideEditorconfig: true,
			// The editor's text has these; the file keeps its own when it is saved.
			endOfLine: "lf",
		});

		if (formatted === source) return true;
		if (editor.state.doc !== doc) return false;

		editor.dispatch(replaceText(editor.state, formatted));
		return true;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		toast(message);
		return false;
	}
}

function getParserForMode(modeName) {
	if (MODE_TO_PARSER[modeName]) return MODE_TO_PARSER[modeName];
	if (modeName.includes("javascript")) return "babel";
	if (modeName.includes("typescript")) return "typescript";
	return null;
}

async function resolvePrettierConfig(file) {
	const overrides = appSettings?.value?.prettier || {};
	const projectConfig = await loadProjectConfig(file.uri).catch((error) => {
		toast(error.message);
	});
	const result = { ...overrides, ...(projectConfig || {}) };
	const { softTab, tabSize } = fileIndentation(file);
	result.useTabs ??= !softTab;
	result.tabWidth ??= tabSize;
	if (file.editorConfig?.lineWidth)
		result.printWidth ??= file.editorConfig.lineWidth;
	return result;
}
