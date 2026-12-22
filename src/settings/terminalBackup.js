import toast from "components/toast";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import platform from "lib/platform";
import FileBrowser from "pages/fileBrowser";
import helpers from "utils/helpers";

const ARCHIVE = "aterm_backup.tar";

/** Saves Linux with everything installed in it to a folder of the user. */
export async function backupTerminal() {
	const folder = await chosen(
		FileBrowser("folder", strings["select folder"]).then(({ url }) => url),
	);
	if (!folder) return;
	await working(strings["backup successful"], async () => {
		await copyTo(await Terminal.backup(), folder);
	});
}

/** Puts a saved Linux in the place of the installed one. */
export async function restoreTerminal() {
	const archive = await chosen(
		new Promise((resolve, reject) => {
			sdcard.openDocumentFile(
				({ uri }) => resolve(uri),
				reject,
				"application/x-tar",
			);
		}),
	);
	if (!archive) return;
	const agreed = await confirm(
		strings.confirm,
		"The backup replaces the installed Linux and all its programs. Open terminals end. Your own files stay.",
	);
	if (!agreed) return;
	await working(strings["restored successfully"], async () => {
		await clearArchive();
		await copyTo(archive, Bridge.file.dataDirectory);
		await Terminal.restore();
	});
}

export async function uninstallTerminal() {
	const agreed = await confirm(
		strings.confirm,
		strings["settings-info-terminal-uninstall"],
	);
	if (!agreed) return;
	await working(strings["uninstalled successfully"], () =>
		Terminal.uninstall(),
	);
}

/** The choice of the user; nothing when they went back. */
async function chosen(choice) {
	try {
		return await choice;
	} catch (error) {
		if (!helpers.isCancelled(error)) toast(helpers.errorMessage(error));
		return "";
	}
}

/** Shows that it goes on, and how it ended. */
async function working(done, task) {
	loader.showTitleLoader();
	try {
		await task();
		alert(strings.success, `${done}.`);
	} catch (error) {
		helpers.error(error);
	} finally {
		// It is as large as the whole Linux.
		await clearArchive().catch(console.error);
		loader.removeTitleLoader();
	}
}

function copyTo(source, folder) {
	return new Promise((resolve, reject) => {
		system.copyToUri(source, folder, ARCHIVE, resolve, reject);
	});
}

function clearArchive() {
	return platform.isIOS
		? Terminal.clearBackup()
		: Executor.execute("rm -rf $PREFIX/aterm_backup.*");
}
