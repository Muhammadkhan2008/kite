import { getAllFolds } from "cm/editorUtils";
import config from "./config";
import filePlace from "./filePlace";
import { addedFolder } from "./openFolder";
import appSettings from "./settings";

let deferDepth = 0;
let deferredSave = false;

/**
 * Runs `task` while coalescing every session save it triggers into a single
 * save once it finishes, so bulk tab operations don't re-serialize all open
 * files per tab.
 * @template T
 * @param {() => Promise<T>|T} task
 * @returns {Promise<T>}
 */
export async function deferSaveState(task) {
	deferDepth++;
	try {
		return await task();
	} finally {
		deferDepth--;
		if (!deferDepth && deferredSave) {
			deferredSave = false;
			saveState();
		}
	}
}

export default function saveState() {
	if (!window.editorManager) return;
	if (deferDepth) {
		deferredSave = true;
		return;
	}

	const filesToSave = [];
	const folders = [];
	const { files, activeFile } = editorManager;
	const { value: settings } = appSettings;

	files.forEach((file) => {
		if (file.type !== "editor") return;
		if (file.id === config.DEFAULT_FILE_SESSION) return;
		// Android lets Kite read a file from another app only once, so the tab
		// does not come back. Its unsaved text exists nowhere else.
		if (file.persistInSession === false && !file.isUnsaved) return;

		const fileJson = {
			id: file.id,
			uri: file.uri,
			type: file.type,
			filename: file.filename,
			pinned: file.pinned,
			persistInSession: file.persistInSession,
			isUnsaved: file.isUnsaved,
			docVersion: file.docVersion,
			savedVersion: file.savedVersion,
			cacheVersion: file.cacheVersion,
			savedMtime: file.savedMtime,
			diskMtime: file.diskMtime,
			hasDiskConflict: file.hasDiskConflict,
			readOnly: file.readOnly,
			SAFMode: file.SAFMode,
			deletedFile: file.deletedFile,
			...filePlace(file),
			editable: file.editable,
			encoding: file.encoding,
			eol: file.eol,
			savedEol: file.savedEol,
			eolOverridden: file.eolOverridden,
			render: activeFile?.id === file.id,
			folds: file.restoredFolds ?? getAllFolds(file.session),
		};

		if (settings.rememberFiles || fileJson.isUnsaved)
			filesToSave.push(fileJson);
	});

	if (settings.rememberFolders) {
		addedFolder.forEach((folder) => {
			const { url, saveState, title, listState, listFiles } = folder;
			folders.push({
				url,
				opts: {
					saveState,
					name: title,
					listState,
					listFiles,
				},
			});
		});
	}

	localStorage.files = JSON.stringify(filesToSave);
	localStorage.folders = JSON.stringify(folders);
}
