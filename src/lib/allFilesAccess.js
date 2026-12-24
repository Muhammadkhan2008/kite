/**
 * "All files access" exists from Android 11 on.
 * @returns {Promise<{state: "not needed"|"granted"|"missing"}>}
 */
export default async function allFilesAccess() {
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
