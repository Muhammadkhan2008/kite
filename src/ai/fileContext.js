import { isSecretPath } from "agent/secrets";
import { activeLanguage, selectedText } from "builtins/editorUtils";
import aiConfig from "./config";

const MOST = 12000;
const PART = /\n\n(?:Selected code|Current file) \((.+?)\):\n```[\s\S]*$/;

/**
 * The question with the selected code or the current file below it. A secret
 * file is not sent to Kite Cloud.
 * @param {string} question
 */
export default function withFile(question) {
	if (!aiConfig.value.includeFileContext) return question;
	const file = editorManager.activeFile;
	if (!file || file.type !== "editor") return question;
	const { filename } = activeLanguage();
	if (aiConfig.activeProvider().cloud && isSecretPath(filename)) {
		return `${question}\n\n[Kite: "${filename}" is open. It looks like a secret file, so its text was not sent.]`;
	}
	const view = editorManager.editor;
	const selection = selectedText(view);
	const code = selection || view.state.doc.toString();
	if (!code.trim()) return question;
	const label = selection ? "Selected code" : "Current file";
	return `${question}\n\n${label} (${filename}):\n\`\`\`\n${code.slice(0, MOST)}\n\`\`\``;
}

/**
 * The conversation for the provider in use. A question asked before with
 * another provider can hold a secret file, which Kite Cloud does not get.
 * @param {import("./client").ChatMessage[]} messages
 */
export function sendable(messages) {
	const { cloud } = aiConfig.activeProvider();
	return messages.map(({ role, content, images, secret, prompt }) => ({
		role,
		images,
		content: cloud ? withoutSecretFiles(content, secret && prompt) : content,
	}));
}

/** @param {string} [question] alone, when a file it names is secret */
function withoutSecretFiles(content, question) {
	if (question) return question;
	return isSecretPath(PART.exec(content)?.[1])
		? content.replace(PART, "")
		: content;
}
