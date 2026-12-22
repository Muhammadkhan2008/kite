/** The prompt is back when nothing more was printed for this long. */
const QUIET = 120;
/** A program that prints on and on, or a shell that prints nothing. */
const PATIENCE = 2000;

/**
 * Ends what is half typed, or what runs, in a shell before a command is typed
 * into it. Ctrl+C makes the shell throw away its input, so a command sent
 * right behind it loses its first letter: this waits for the prompt.
 * @param {{terminal: import("@xterm/xterm").Terminal, write: (data: string) => void}} component
 * @returns {Promise<void>}
 */
export default function clearLine(component) {
	return new Promise((resolve) => {
		let quiet = null;
		const printed = component.terminal.onWriteParsed(() => {
			clearTimeout(quiet);
			quiet = setTimeout(done, QUIET);
		});
		const late = setTimeout(done, PATIENCE);
		component.write("\x03");

		function done() {
			clearTimeout(quiet);
			clearTimeout(late);
			printed.dispose();
			resolve();
		}
	});
}
