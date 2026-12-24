import settings from "./settings";

/**
 * Shows the code in this theme from now on.
 * @param {string} id
 * @returns {boolean} false when the editor cannot use the theme
 */
export default function useEditorTheme(id) {
	if (!editorManager.editor.setTheme(id)) return false;
	settings.update({ editorTheme: id }, false);
	return true;
}
