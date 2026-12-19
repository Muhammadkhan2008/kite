const STORAGE_KEY = "kite.profile";

const listeners = new Set();

/**
 * The local Kite profile. It lives only on this device until Kite Cloud
 * accounts are available.
 */
export default {
	get,
	update,
	initials,
	onChange,
};

/**
 * @returns {{name: string, plan: "free" | "cloud", signedIn: boolean}}
 */
function get() {
	try {
		const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
		return { name: "", plan: "free", signedIn: false, ...stored };
	} catch {
		return { name: "", plan: "free", signedIn: false };
	}
}

function update(partial) {
	const next = { ...get(), ...partial };
	localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	for (const listener of listeners) listener(next);
	return next;
}

function initials(name = "") {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (!parts.length) return "";
	const letters =
		parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0][0];
	return letters.toUpperCase();
}

function onChange(callback) {
	listeners.add(callback);
	return () => listeners.delete(callback);
}
