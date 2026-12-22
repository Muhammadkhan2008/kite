import confirm from "dialogs/confirm";

const DECLINED_KEY = "kite.storageAccess.declined";
const QUESTION =
	"The terminal needs “All files access” to read and run files in your phone storage (/sdcard). Open the setting now?";
let asked = false;

/**
 * Android 11+ only lets the Alpine terminal read files in /sdcard when the
 * app has "All files access". Asks once per session, and not again after
 * the user says no (Settings › Terminal › All file access still works).
 * @param {{force?: boolean, question?: string}} [options]
 * @returns {Promise<boolean>} true when access is already granted
 */
export default async function ensureAllFilesAccess(options = {}) {
	const { system } = globalThis;
	const { state } = await allFilesAccess();
	if (state !== "missing") return true;
	if (!options.force && (asked || localStorage.getItem(DECLINED_KEY))) {
		return false;
	}
	asked = true;
	const allow = await confirm(
		"Allow file access",
		options.question || QUESTION,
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

/**
 * "All files access" exists from Android 11 on.
 * @returns {Promise<{state: "not needed"|"granted"|"missing"}>}
 */
export async function allFilesAccess() {
	const { system, ANDROID_SDK_INT: sdk } = globalThis;
	if (!system?.hasGrantedStorageManager || !(Number(sdk) >= 30)) {
		return { state: "not needed" };
	}
	return { state: (await granted(system)) ? "granted" : "missing" };
}

function granted(system) {
	return new Promise((resolve) => {
		system.hasGrantedStorageManager(
			(value) => resolve(String(value) === "true"),
			() => resolve(true),
		);
	});
}
