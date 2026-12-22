import openTerminals from "components/terminal/openTerminals";
import settings from "lib/settings";

const KEY = "kite.systemTerminalTheme";

/**
 * Gives the terminals the theme that goes with an app theme.
 * @param {string} theme name of a terminal theme
 * @param {boolean} system it came with the "System" app theme
 */
export default function setTerminalTheme(theme, system) {
	if (system) localStorage.setItem(KEY, theme);
	settings.update(
		{ terminalSettings: { ...settings.value.terminalSettings, theme } },
		false,
	);
	openTerminals.applySetting("theme", theme);
}

/**
 * The terminals follow the device after "System" was picked, until the user
 * picks a terminal theme of their own.
 */
export function terminalFollowsSystem() {
	const last = localStorage.getItem(KEY);
	return !!last && settings.value.terminalSettings?.theme === last;
}
