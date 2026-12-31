const KEY = "kite.privateStorage";

/**
 * Settings, extensions and unsaved text are for Kite alone. Other apps can
 * change what is on shared storage up to Android 10, and programs in Kite's
 * terminal on every version. A new install keeps it all in Kite's private
 * folder, which neither can reach; an existing one stays where its files are.
 */
export default function usesPrivateStorage() {
	if (!localStorage.versionCode) localStorage.setItem(KEY, "1");
	return localStorage.getItem(KEY) === "1";
}
