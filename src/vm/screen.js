import { quote } from "lib/alpine";
import findBrowser from "./browser.sh?raw";
import { capture } from "./remote";
import startScript from "./startScreen.sh?raw";

/** Models read coordinates best from a picture that is not made smaller. */
const SIZE = "1280x800";
const START_SECONDS = 900;
const SHOT = "/tmp/kite-screen.jpg";
const DISPLAY = "export DISPLAY=:99";
const OFF =
	"The VM has no running screen yet. Call vm_start_screen first; it installs what is missing.";

/** Installs what a screen needs and starts it. */
export async function startScreen(vm, { signal, onOutput } = {}) {
	const { code, output } = await capture(
		vm,
		`sh -c ${quote(`${findBrowser}\n${startScript}`)} screen ${SIZE}`,
		{ timeout: START_SECONDS, signal, onOutput },
	);
	const text = output.trim();
	if (code) throw new Error(`The screen could not be started. ${text}`);
	return text.split("\n").pop();
}

/** @returns {string} shell commands that show a web address on the screen */
export function browse(url) {
	return `${findBrowser}\n${start(`$(browser) ${quote(url)}`)}`;
}

/** @returns {string} the shell command goes on by itself, in a window */
export function start(command) {
	return `setsid nohup ${command} >/dev/null 2>&1 </dev/null &`;
}

/**
 * Does something on the screen, waits for it to show, and takes a picture.
 * @param {import("./vms").Vm} vm
 * @param {string} action shell commands
 * @param {{pause?: number, signal?: AbortSignal}} [options] seconds to wait
 * @returns {Promise<{text: string, images: string[]}>}
 */
export async function onScreen(vm, action, { pause = 1, signal } = {}) {
	const script = [
		DISPLAY,
		`xdotool getdisplaygeometry >/dev/null 2>&1 || { echo OFF; exit 3; }`,
		action && `{ ${action}\n} || exit 4`,
		`sleep ${Math.min(30, Math.max(0, Number(pause) || 0))}`,
		"echo; echo WINDOW $(xdotool getactivewindow getwindowname 2>/dev/null)",
		`scrot -o -p -q 70 ${SHOT} && echo PICTURE && base64 -w0 ${SHOT}`,
	]
		.filter(Boolean)
		.join("\n");
	const { code, output } = await capture(vm, script, { timeout: 90, signal });
	if (code === 3) throw new Error(OFF);
	const [words, picture] = output.split("\nPICTURE\n");
	const [said, title = ""] = words.split("\nWINDOW ");
	if (code || !picture) {
		throw new Error(`It did not work on the screen: ${words.trim()}`);
	}
	return {
		text: [
			said.trim(),
			`The picture shows the screen (${SIZE}) now.${title.trim() ? ` Window in front: ${title.trim()}` : ""}`,
		]
			.filter(Boolean)
			.join("\n"),
		images: [`data:image/jpeg;base64,${picture.trim()}`],
	};
}
