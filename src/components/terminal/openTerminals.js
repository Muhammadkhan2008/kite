import fonts from "lib/fonts";
import TerminalThemeManager from "./terminalThemeManager";

/** Settings that change the size of a letter, so other columns and rows fit. */
const LETTER_SIZE = ["fontSize", "fontFamily", "fontWeight", "letterSpacing"];

const XTERM_OPTIONS = [
	...LETTER_SIZE,
	"cursorBlink",
	"cursorStyle",
	"cursorInactiveStyle",
	"scrollback",
	"tabStopWidth",
	"convertEol",
];

/** @type {Set<import("./terminal").default>} */
const terminals = new Set();

/** Every open terminal: editor tabs and the shells of the panel at the bottom. */
export default {
	add: (terminal) => void terminals.add(terminal),
	remove: (terminal) => void terminals.delete(terminal),
	applySetting,
};

/**
 * @param {string} key a key of the terminal settings
 * @param {unknown} value
 */
async function applySetting(key, value) {
	if (key === "fontFamily") {
		try {
			await fonts.loadFont(value);
		} catch (error) {
			console.warn(`Failed to load font ${value}:`, error);
		}
	}
	const option = key === "fontFamily" ? fonts.family(value) : value;
	for (const terminal of terminals) applyTo(terminal, key, option);
}

function applyTo(terminal, key, value) {
	switch (key) {
		case "theme":
			terminal.updateOptions({ theme: TerminalThemeManager.getTheme(value) });
			return;
		case "showScrollbar":
			terminal.updateScrollbarVisibility(value);
			return;
		case "imageSupport":
			terminal.updateImageSupport(value);
			return;
		case "fontLigatures":
			terminal.updateFontLigatures(value);
			return;
	}
	if (!XTERM_OPTIONS.includes(key)) return;
	terminal.updateOptions({ [key]: value });
	// A hidden one has no size. It is fitted when its tab is shown.
	if (!LETTER_SIZE.includes(key) || !terminal.container?.clientWidth) return;
	terminal.fitAndResizeTerminal();
	terminal.touchSelection?.updateCellDimensions();
}
