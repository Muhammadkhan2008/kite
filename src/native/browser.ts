import settings from "lib/settings";
import themes from "theme/list";
import type { NativeCallback } from "./bridge";

const SERVICE = "Browser";
interface BrowserOptions {
	ephemeral?: boolean;
	onError?: NativeCallback;
}

/** The page an agent wanted to show while the user was in another app. */
let waiting: (() => void) | null = null;

export default { open };

/** Android opens no screen of an app in the background, so that page waits. */
function open(
	url: string,
	isConsole: boolean = false,
	options: BrowserOptions = {},
) {
	const isWaiting = !!waiting;
	waiting = null;
	if (document.visibilityState !== "hidden") {
		openNow(url, isConsole, options);
		return;
	}
	waiting = () => openNow(url, isConsole, options);
	if (!isWaiting) document.addEventListener("visibilitychange", openWaiting);
}

function openWaiting() {
	if (document.visibilityState === "hidden") return;
	document.removeEventListener("visibilitychange", openWaiting);
	waiting?.();
	waiting = null;
}

function openNow(url: string, isConsole: boolean, options: BrowserOptions) {
	const ACTION = "open";
	const success = () => {};
	const error = options.onError ?? console.error;
	const theme = themes.get(settings.value.appTheme).toJSON("hex");
	Bridge.exec(success, error, SERVICE, ACTION, [
		url,
		theme,
		isConsole,
		options.ephemeral === true,
	]);
}
