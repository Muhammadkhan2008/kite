const KEY = "kite.privateStorage";

/**
 * Android 10 and older let other apps read and change what is on shared
 * storage: settings, plugins, unsaved text. A new install there keeps it all
 * in Kite's private folder; an existing one stays where its files are.
 */
export default function usesPrivateStorage(sdkInt) {
	if (!localStorage.versionCode && sdkInt < 30) localStorage.setItem(KEY, "1");
	return localStorage.getItem(KEY) === "1";
}
