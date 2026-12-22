import { isSecretPath } from "agent/secrets";
import { activeLanguage, selectedText } from "builtins/editorUtils";
import aiConfig from "./config";

const MOST = 12000;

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
