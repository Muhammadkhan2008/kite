import appSettings from "lib/settings";

const EVENT = "update:formatter";
/** The one that waits. The user may have left the list without choosing. */
let waiting = null;

/**
 * Formats a file as soon as the user has chosen a formatter for its language.
 * @param {object} file the file Format was pressed for
 * @param {string} mode its language
 */
export default function formatWhenChosen(file, mode) {
	appSettings.off(EVENT, waiting);
	waiting = () => {
		appSettings.off(EVENT, waiting);
		const chosen = appSettings.value.formatter[mode];
		if (chosen && editorManager.activeFile === file) acode.format(false);
	};
	appSettings.on(EVENT, waiting);
}
