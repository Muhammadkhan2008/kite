const KEY = "kite.systemEditorTheme";

/** The editor theme that goes with the device's light or dark mode. */
export default function getSystemEditorTheme(darkTheme) {
	return darkTheme ? "kiteDark" : "githubLight";
}

/**
 * With the "System" app theme the editor follows the device, until the user
 * picks an editor theme of their own.
 */
export function followsSystem(editorTheme) {
	const last = localStorage.getItem(KEY);
	return last
		? editorTheme === last
		: [true, false].map(getSystemEditorTheme).includes(editorTheme);
}

/** Remembers which editor theme came with the app theme, not from the user. */
export function rememberEditorTheme(editorTheme) {
	localStorage.setItem(KEY, editorTheme);
}
