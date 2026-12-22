/**
 * Termux shares its files like a memory card, but it cannot rename them.
 * @param {string} [url]
 */
export default function isTermux(url) {
	return Boolean(url?.startsWith("content://com.termux.documents/tree/"));
}
