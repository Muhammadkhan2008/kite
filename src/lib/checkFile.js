import { getAllLspPlugins } from "cm/lsp/clientLoader";
import { isChecked } from "cm/lsp/diagnostics";
import { getServersForLanguage } from "cm/lsp/serverRegistry";
import { problemLines, problemReport } from "./fileProblems";
import openFile from "./openFile";

/** A language server that is not there by then does not run for this file. */
const ATTACHED_IN = 5000;
/** The first look at a big project takes a server a while. */
const CHECKED_IN = 20000;

/**
 * Shows a file in the editor and waits until its language servers checked the
 * text as it is now. They look only at the file on screen, so an old list, or
 * none, would say nothing about a file that was just changed.
 * @param {string} url
 * @param {string} name what the report calls the file
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>} the problems, or why nobody can tell
 */
export default async function checkFile(url, name, signal) {
	await openFile(url, { render: true });
	const file = editorManager.getFile(url, "uri");
	if (file?.type !== "editor") {
		throw new Error(`${name} cannot be opened as text, so nothing checks it.`);
	}
	const hasServer = () =>
		getAllLspPlugins(editorManager.editor, "diagnostics").length > 0;
	const isDone = () => isChecked(editorManager.editor);

	const isKnown = getServersForLanguage(file.currentMode || "").length > 0;
	if (!isKnown || !(await until(hasServer, ATTACHED_IN))) {
		return `Not checked: no language server runs for ${name}. Use the project's own compiler, linter or tests.`;
	}
	const wasChecked = await until(isDone, CHECKED_IN);
	const lines = problemLines(file, name);
	if (!wasChecked) {
		const known = lines.length ? "Known so far:" : "Nothing is known yet.";
		return problemReport(
			lines,
			`The language server has not finished with ${name}. ${known}`,
		);
	}
	return problemReport(
		lines,
		lines.length ? "" : `No errors or warnings in ${name}.`,
	);

	async function until(test, ms) {
		const end = Date.now() + ms;
		while (Date.now() < end) {
			if (signal?.aborted) {
				throw Object.assign(new Error("Stopped"), { name: "AbortError" });
			}
			if (editorManager.activeFile !== file) {
				throw new Error(
					`${name} was not checked: the user opened another file meanwhile.`,
				);
			}
			if (file.loaded && test()) return true;
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		return false;
	}
}
