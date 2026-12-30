import fsOperation from "fileSystem";
import replaceText from "cm/replaceText";
import checkFiles from "lib/checkFiles";
import openFile from "lib/openFile";
import { detectEol, getEolSeparator } from "utils/eol";
import { encodingFor, readTextFile } from "utils/textEncoding";
import Url from "utils/Url";
import { ensureFolders } from "./workspace";

/**
 * Text of a file, from the editor when it is open there (unsaved edits).
 * Line breaks are always "\n", as models write them; writeText puts the
 * file's own back.
 */
export async function readText(url) {
	const open = openEditor(url);
	if (!open) return plain((await readTextFile(fsOperation(url))).text);
	await open.load?.();
	if (!open.isUnsaved && !(await fsOperation(url).exists())) {
		throw new Error("The file does not exist any more");
	}
	// A command may have changed it a moment ago.
	if (!open.isUnsaved) await checkFiles.quietly([open]);
	return open.session.doc.toString();
}

/** The file's text now (editor buffer first), or null if it does not exist. */
export async function currentText(url) {
	if (!openEditor(url)?.isUnsaved && !(await fsOperation(url).exists())) {
		return null;
	}
	return readText(url);
}

/** @returns {Promise<"windows"|"unix">} the line breaks a file uses */
export async function eolOf(url) {
	const open = openEditor(url);
	if (open?.eol) return open.eol;
	return detectEol((await readTextFile(fsOperation(url))).text);
}

/**
 * Writes a file through the editor when it is open there, else on disk.
 * @param {{url: string}} workspace
 * @param {string[]} parts path below the workspace
 * @param {string} url
 * @param {string} content
 * @param {"windows"|"unix"} [eol] line breaks of a file that does not exist
 */
export async function writeText(workspace, parts, url, content, eol) {
	const name = parts[parts.length - 1];
	const open = openEditor(url);
	if (open) {
		await open.load?.();
		// A command deleted it: the editor saves into a file that is there.
		if (!(await fsOperation(url).exists())) {
			const folder = await ensureFolders(workspace, parts.slice(0, -1));
			await fsOperation(folder).createFile(name, withEol(content, open.eol));
		}
		open.makeActive();
		const view = editorManager.editor;
		view.dispatch(replaceText(view.state, content));
		if (await open.save()) return;
		throw new Error(
			`${name} was changed in the editor but could not be saved. The file on disk is still the old one. Tell the user.`,
		);
	}
	const folderUrl = await ensureFolders(workspace, parts.slice(0, -1));
	const fileUrl = Url.join(folderUrl, name);
	const fs = fsOperation(fileUrl);
	if (await fs.exists()) {
		const old = await readTextFile(fs);
		const text = withEol(content, detectEol(old.text));
		await fs.writeFile(text, await encodingFor(text, old.encoding));
	} else {
		await fsOperation(folderUrl).createFile(name, withEol(content, eol));
	}
	await openFile(fileUrl, { render: true });
}

/**
 * How Undo reads and restores files of one project.
 * @param {{url: string}} workspace
 */
export function undoIo(workspace) {
	return {
		read: currentText,
		write: (file, text) =>
			writeText(workspace, file.path.split("/"), file.url, text, file.eol),
		async remove(file) {
			const open = editorManager.getFile(file.url, "uri");
			if (open) open.remove(true);
			if (await fsOperation(file.url).exists()) {
				await fsOperation(file.url).delete();
			}
		},
	};
}

/** @returns {string} the text with "\n" line breaks */
export function plain(text) {
	return text.replace(/\r\n?/g, "\n");
}

function withEol(text, eol) {
	return plain(text).replace(/\n/g, getEolSeparator(eol));
}

function openEditor(url) {
	const file = editorManager.getFile(url, "uri");
	return file?.type === "editor" && file.session ? file : null;
}
