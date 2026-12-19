import confirm from "dialogs/confirm";

const DECLINED_KEY = "kite.storageAccess.declined";
let asked = false;

/**
 * Android 11+ only lets the Alpine terminal read files in /sdcard when the
 * app has "All files access". Asks once per session, and not again after
 * the user says no (Settings › Terminal › All file access still works).
 * @param {{force?: boolean}} [options]
 * @returns {Promise<boolean>} true when access is already granted
 */
export default async function ensureAllFilesAccess(options = {}) {
	const system = globalThis.system;
	if (!system?.hasGrantedStorageManager) return true;
	if (!(Number(globalThis.ANDROID_SDK_INT) >= 30)) return true;
	if (await granted(system)) return true;
	if (!options.force && (asked || localStorage.getItem(DECLINED_KEY))) {
		return false;
	}
	asked = true;
	const allow = await confirm(
		"Allow file access",
		"The terminal needs “All files access” to read and run files in your phone storage (/sdcard). Open the setting now?",
	);
	if (!allow) {
		localStorage.setItem(DECLINED_KEY, "1");
		return false;
	}
	localStorage.removeItem(DECLINED_KEY);
	system.requestStorageManager(
		() => {},
		() => {},
	);
	return false;
}

function granted(system) {
	return new Promise((resolve) => {
		system.hasGrantedStorageManager(
			(value) => resolve(String(value) === "true"),
			() => resolve(true),
		);
	});
}
