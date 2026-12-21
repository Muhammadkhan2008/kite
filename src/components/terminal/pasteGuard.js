import select from "dialogs/select";

const PREVIEW_LINES = 4;
const PREVIEW_WIDTH = 60;

/**
 * Pasting several lines into a shell runs every line as a command. For code
 * (JavaScript, Python, …) that means a stream of "command not found" errors,
 * so a multi-line paste asks first where the text should go. The dialog
 * names the tab, previews the text and says whether the shell waits for
 * Enter. It never presses Enter itself.
 * @param {(text: string) => void} pasteIntoShell
 * @param {string} text
 * @param {{label?: string, waitsForEnter?: boolean}} [target]
 */
export default async function guardedPaste(pasteIntoShell, text, target = {}) {
	const lines = String(text || "")
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.filter((line) => line.trim());
	if (lines.length < 2) {
		pasteIntoShell(text);
		return;
	}
	const code = looksLikeCode(lines);
	const choices = [
		{
			value: "shell",
			text: "Paste into terminal",
			subText: shellNote(target),
			icon: "terminal",
		},
		{
			value: "file",
			text: "Paste into a new file",
			subText: "Review and save it before running",
			icon: "document-add-outline",
		},
		{
			value: "agent",
			text: "Send to the AI agent",
			subText: "Ask the agent what to do with it",
			icon: "zap",
		},
	];
	if (code) choices.push(choices.shift());
	choices.unshift({
		value: undefined,
		text: "Preview",
		subText: preview(lines),
		icon: "notes",
		className: "paste-preview",
	});
	const choice = await select(`Paste ${lines.length} lines`, choices, {
		className: "paste-guard",
	}).catch(() => null);
	if (choice === "shell") pasteIntoShell(text);
	else if (choice === "file") await pasteIntoFile(text);
	else if (choice === "agent") await sendToAgent(text);
}

/** Code keywords and syntax that shells do not use. */
export function looksLikeCode(lines) {
	return lines.some((line) =>
		/^\s*(const|let|var|function|class|import|export|return|def|async|await)\b|[;{}]\s*$|=>|^\s*\w+\s*:\s|^\s*(\/\/|#include|<\w)/.test(
			line,
		),
	);
}

/** Where the text goes and when it runs. */
export function shellNote({ label, waitsForEnter } = {}) {
	const where = label ? `Goes to ${label}. ` : "";
	return waitsForEnter
		? `${where}Nothing runs until you press Enter.`
		: `${where}Each line runs as a command when pasted.`;
}

/** The first lines, shortened, with a count of the rest. */
export function preview(lines) {
	const shown = lines
		.slice(0, PREVIEW_LINES)
		.map((line) =>
			line.length > PREVIEW_WIDTH ? `${line.slice(0, PREVIEW_WIDTH)}…` : line,
		);
	const rest = lines.length - shown.length;
	if (rest > 0) shown.push(`… ${rest} more line${rest === 1 ? "" : "s"}`);
	return shown.join("\n");
}

async function pasteIntoFile(text) {
	const { default: EditorFile } = await import("lib/editorFile");
	new EditorFile("pasted.txt", { text, isUnsaved: true });
}

async function sendToAgent(text) {
	const { openChat } = await import("ai/chatPanel");
	await openChat(
		`I pasted this into the terminal:\n\n\`\`\`\n${text}\n\`\`\`\n\n`,
		{
			send: false,
		},
	);
}
