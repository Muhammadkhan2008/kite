import confirm from "dialogs/confirm";

/**
 * Asks before an extension that is not from the Kite store is installed.
 * Extensions run inside Kite: nothing separates them from what it holds.
 * @param {string} name the extension, or where it comes from
 * @returns {Promise<boolean>}
 */
export default function trustExtension(name) {
	return confirm(
		"Install extension",
		`${name} is not from the Kite store, so nobody checked it. An extension can read your files and chats and use your accounts in Kite. Install it only if you know its author.`,
	);
}
