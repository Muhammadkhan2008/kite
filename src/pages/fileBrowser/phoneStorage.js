import allFilesAccess from "lib/allFilesAccess";
import ensureAllFilesAccess from "lib/storageAccess";
import util from "./util";

export const PHONE_STORAGE = "internal-storage";
const NAME = "Internal storage";
const QUESTION =
	"Kite needs “All files access” to open the folders in your phone's storage. Open the setting now?";

/**
 * Adds the phone's own storage to the list of storages. From Android 11 on it
 * can be opened by its path once the user turned on "All files access"; until
 * then a tap on it asks.
 * @param {Array<object>} storages
 * @returns {Promise<boolean>} whether SD cards can be opened by path too
 */
export async function addPhoneStorage(storages) {
	const { state } = await allFilesAccess();
	if (state === "not needed") return false;
	const granted = state === "granted";
	const url = granted ? Bridge.file.externalRootDirectory : "";
	util.pushFolder(storages, NAME, url, {
		uuid: PHONE_STORAGE,
		notRemovable: true,
	});
	return granted;
}

/**
 * Asks for "All files access" after a tap on the phone's storage.
 * @param {() => void} reload shows the list again, once the user is back
 */
export async function askForPhoneStorage(reload) {
	const granted = await ensureAllFilesAccess({
		force: true,
		question: QUESTION,
	});
	if (granted) reload();
	else document.addEventListener("resume", reload, { once: true });
}
