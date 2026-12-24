import { readText } from "agent/fileText";
import projectFiles from "agent/projectFiles";
import { isSecretPath } from "agent/secrets";
import { getWorkspace, resolvePath } from "agent/workspace";
import aiConfig from "./config";

const MENTION = /(?:^|\s)@(?:"([^"\n]+)"|(\S+))/g;
const MOST_FILES = 5;
const MOST_TEXT = 12_000;

/** How a path is written in a message. */
export function mention(path) {
	return /\s/.test(path) ? `@"${path}"` : `@${path}`;
}

/** What a message names with "@", also "@app.js," in a sentence. */
export function mentionsIn(text) {
	const paths = [...text.matchAll(MENTION)].map(
		([, quoted, plain]) => quoted || plain.replace(/[.,;:!?)\]]+$/, ""),
	);
	return [...new Set(paths)].filter(Boolean);
}

/**
 * The files a question names, for a model that cannot read them itself. A
 * secret file is not sent to Kite Cloud.
 * @param {string} question
 * @returns {Promise<{text: string, hasSecret: boolean}>}
 */
export async function mentionedFiles(question) {
	const names = mentionsIn(question);
	if (!names.length) return { text: "", hasSecret: false };
	const workspace = await getWorkspace();
	const { cloud } = aiConfig.activeProvider();
	const texts = [];
	let hasSecret = false;
	for (const name of names) {
		if (texts.length === MOST_FILES) break;
		const isSecret = isSecretPath(name);
		const text =
			cloud && isSecret
				? `[Kite: "${name}" looks like a secret file, so its text was not sent.]`
				: await textOf(name, workspace);
		if (text === null) continue;
		texts.push(`\n\n${text}`);
		hasSecret ||= isSecret && !cloud;
	}
	return { text: texts.join(""), hasSecret };
}

/** Null for a word that only looks like a file, such as "@media". */
async function textOf(name, workspace) {
	try {
		const { url } = resolvePath(workspace, name);
		if (name.endsWith("/")) {
			const paths = await projectFiles(url);
			return paths.length
				? `Folder (${name}):\n${paths.slice(0, 200).join("\n")}`
				: null;
		}
		const text = await readText(url);
		return `File (${name}):\n\`\`\`\n${text.slice(0, MOST_TEXT)}\n\`\`\``;
	} catch {
		return null;
	}
}
