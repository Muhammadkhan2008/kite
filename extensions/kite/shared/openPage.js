/**
 * Shows a full page that the Back key closes.
 * @param {string} id
 * @param {string} title
 * @param {HTMLElement} body
 * @param {() => void} [onClose]
 * @returns {HTMLElement & {hide: () => void}}
 */
export default function openPage(id, title, body, onClose) {
	const actionStack = acode.require("actionStack");
	const page = acode.require("page")(title);
	page.body = body;
	page.onhide = () => {
		actionStack.remove(id);
		onClose?.();
	};
	actionStack.push({ id, action: page.hide });
	app.append(page);
	return page;
}
