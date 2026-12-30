import fsOperation from "fileSystem";
import { Text } from "@codemirror/state";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import { detectEol } from "utils/eol";
import helpers from "utils/helpers";

let checkFileEnabled = true;

/** Memory cards tell a file's time only every two seconds. */
const YOUNG = 3000;
/** How many deleted files a message names. */
const NAMED = 5;
/**
 * Files that were read right after they were written. More text can follow
 * with the same time, so their time alone does not say that nothing changed.
 * @type {WeakSet<EditorFile>}
 */
const young = new WeakSet();

Object.defineProperty(checkFiles, "check", {
	set(value) {
		checkFileEnabled = value;
	},
	get() {
		return checkFileEnabled;
	},
});

/** Looks at some files only and reloads the ones without unsaved edits. */
checkFiles.quietly = (files) => checkFiles({ only: files, quiet: true });

/**
 * @param {{only?: EditorFile[], quiet?: boolean}} [options] `quiet` reloads
 * changed files without asking; used while an agent or a command works.
 */
export default async function checkFiles({ only, quiet } = {}) {
	if (!window.editorManager) return;
	if (checkFileEnabled === false) {
		checkFileEnabled = true;
		return;
	}
	const files = only || editorManager.files;
	const deleted = [];

	for (const file of [...files].reverse()) {
		try {
			await checkFile(file);
		} catch (error) {
			console.warn("Failed to check file", error);
		}
	}
	if (deleted.length) {
		await new Promise((resolve) => {
			alert(strings.info, deletedText(deleted.reverse()), resolve);
		});
	}

	/**
	 * @typedef {import('./editorFile').default} EditorFile
	 */

	/**
	 * Checks a file for changes
	 * @param {EditorFile} file File to check
	 * @returns {Promise<void>}
	 */
	async function checkFile(file) {
		if (file?.type !== "editor" || !file.tab || !file.loaded || file.loading)
			return;

		if (file.uri) {
			const fs = fsOperation(file.uri);
			if (!fs) return;
			const exists = fs.exists ? await fs.exists() : true;
			if (!file.tab) return;

			// Git and editors replace a file by removing it first.
			if (!exists && quiet) return;
			if (!exists && !file.readOnly) {
				file.isUnsaved = true;
				file.uri = null;
				editorManager.onupdate("file-changed");
				editorManager.emit("update", "file-changed");
				deleted.push(file.filename);
				return;
			}

			let mtime = null;
			if (file.hasVersionMetadata && file.savedMtime != null) {
				const stat = await fs.stat?.().catch(() => null);
				// Kite's own save of the text is no change by somebody else.
				if (!file.tab || (file.isSaving && file.isUnsaved)) return;
				mtime = helpers.getStatMtime(stat);
				if (mtime != null) {
					if (mtime === file.savedMtime && !young.has(file)) return;
					const alreadyWarnedConflict =
						file.hasDiskConflict && file.diskMtime === mtime;
					file.markDiskChanged({ mtime });
					if (file.hasDiskConflict) {
						editorManager.onupdate("file-changed");
						editorManager.emit("update", "file-changed");
						console.warn(
							`File changed on disk while unsaved: ${file.filename}`,
						);
						if (!alreadyWarnedConflict) {
							await new Promise((resolve) => {
								alert(
									strings.warning,
									`${file.filename} changed on disk while you have unsaved edits. Saving now may overwrite the external changes.`,
									resolve,
								);
							});
						}
						return;
					}
				}
			}

			if (file.isUnsaved) return;

			const docVersion = file.docVersion;
			const eol = file.eol;
			const savedEol = file.savedEol;
			const eolOverridden = file.eolOverridden;
			const uri = file.uri;
			if (Date.now() - mtime < YOUNG) young.add(file);
			else young.delete(file);
			const text = await fs.readFile(file.encoding);
			if (
				!file.tab ||
				file.isUnsaved ||
				file.uri !== uri ||
				file.docVersion !== docVersion ||
				file.eol !== eol ||
				file.savedEol !== savedEol ||
				file.eolOverridden !== eolOverridden
			) {
				return;
			}
			const diskEol = detectEol(text);
			const diskDoc = Text.of(String(text ?? "").split(/\r\n?|\n/));
			const currentDoc = file.session?.doc;

			if (!currentDoc?.eq?.(diskDoc)) {
				try {
					const confirmation =
						quiet ||
						(await confirm(
							strings.warning,
							file.filename + strings["file changed"],
						));

					if (!confirmation || !file.tab) return;

					if (!quiet) editorManager.getFile(file.id, "id")?.makeActive();

					file.markChanged = false;
					try {
						file.session.setValue(text);
						file.markLoaded({ mtime, eol: diskEol });
					} finally {
						file.markChanged = true;
					}
					await file.flushCacheWrite();
				} catch (error) {
					// ignore
				}
			} else if (file.hasVersionMetadata) {
				file.markLoaded({ mtime, eol: diskEol });
			}
		}
	}

	if (!quiet && !editorManager.activeFile) {
		app.focus();
	}
}

function deletedText(names) {
	if (names.length === 1) {
		return strings["file has been deleted"].replace("{file}", names[0]);
	}
	const more = names.length - NAMED;
	const list = names.slice(0, NAMED).join(", ");
	return `${names.length} open files have been deleted: ${list}${more > 0 ? ` and ${more} more` : ""}. Their text stays here until you close them.`;
}
