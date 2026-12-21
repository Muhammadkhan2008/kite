/**
 * The tab name of every open Kite shell, by its process id, so lists such as
 * Running processes can say which tab a shell belongs to.
 */
const names = new Map();

export default {
	/**
	 * @param {string|number|null|undefined} pid
	 * @param {string} name
	 */
	set(pid, name) {
		if (pid) names.set(String(pid), name);
	},
	/** @param {string|number|null|undefined} pid */
	remove(pid) {
		if (pid) names.delete(String(pid));
	},
	/** @param {string|number} pid */
	get(pid) {
		return names.get(String(pid)) || "";
	},
};
