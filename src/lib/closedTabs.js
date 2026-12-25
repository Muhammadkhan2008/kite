import filePlace from "./filePlace";

const MOST = 20;
let closed = [];

const closedTabs = {
	/**
	 * Called as a tab is closed. A file that Android lends only once cannot be
	 * read again.
	 * @param {import("./editorFile").default} file
	 */
	add(file) {
		const { uri, encoding, persistInSession } = file;
		if (!uri || persistInSession === false) return;
		closed = closed.filter((tab) => tab.uri !== uri).slice(1 - MOST);
		closed.push({ uri, encoding, ...filePlace(file) });
	},

	/** The tab closed last that is not open again, taken from the list. */
	take() {
		closed = closed.filter(isClosed);
		return closed.pop();
	},

	get any() {
		return closed.some(isClosed);
	},
};

export default closedTabs;

function isClosed({ uri }) {
	return !editorManager.getFile(uri, "uri");
}
